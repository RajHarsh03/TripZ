import { test, expect, describe, vi } from "vitest";
import { sendInvitation } from "../src/shared/mail";
vi.mock("../src/shared/mail", () => ({ sendInvitation: vi.fn() }));
import request from "supertest";
import { db } from "../src/api/core";
import { application } from "../src/api/app";
import { cleanupChats } from "../src/api/ai/history";
import { reserveRequest, usage } from "../src/api/ai/usage";
describe.runIf(
  process.env.TRIPZ_EPHEMERAL === "1" &&
    new URL(process.env.NEON_DATABASE_URL || "http://invalid").hostname ===
      "127.0.0.1",
)("PostgreSQL", () => {
  test("AI quota is atomic, isolated by account and resets on the next IST day", async () => {
    vi.stubEnv("AI_DAILY_LIMIT", "2");
    try {
      const [a, b] = await Promise.all(["quota-a", "quota-b"].map(name =>
        db.user.create({ data: { name, clerkId: name, email: name + "@example.com" } })));
      const client = request(application([(_, s, next) => {
        s.locals.user = a;
        next();
      }], "http://127.0.0.1:3010"));
      const read = () => client.get("/api/ai/usage").set("Authorization", "Bearer fixture");
      await client.get("/api/ai/usage").expect(401);
      await read().expect(200, { limit: 2, remaining: 2 });
      const results = await Promise.allSettled(Array.from({ length: 6 }, () => reserveRequest(a.id)));
      expect(results.filter(r => r.status === "fulfilled")).toHaveLength(2);
      await expect(reserveRequest(a.id)).rejects.toMatchObject({ status: 429 });
      await read().expect(200, { limit: 2, remaining: 0 });
      expect(await usage(b.id)).toEqual({ limit: 2, remaining: 2 });
      await db.$executeRaw`UPDATE ai_usage SET day = day - 1 WHERE "userId" = ${a.id}::uuid`;
      await read().expect(200, { limit: 2, remaining: 2 });
      await reserveRequest(a.id);
      await read().expect(200, { limit: 2, remaining: 1 });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("migration and health", async () => {
    const http = request(
      application([(_r, s) => s.sendStatus(401)], "http://127.0.0.1:3010"),
    );
    await http.get("/health").expect(200);
    await http.get("/ready").expect(200);
    await http.get("/api/me").expect(401);
    const user = await db.user.create({
      data: { clerkId: "new-account", name: "New", email: "new@example.com" },
    });
    const client = request(
      application(
        [
          (_, s, next) => {
            s.locals.user = user;
            next();
          },
        ],
        "http://127.0.0.1:3010",
      ),
    );
    await client
      .get("/api/trips")
      .set("Authorization", "Bearer fixture")
      .expect(200, []);
  });

  test("permissions, retry, concurrent repayment, archival and isolation", async () => {
    const users = await Promise.all(
      ["a", "b", "c", "d"].map((name) =>
        db.user.create({
          data: { name, email: name + "@example.com", clerkId: name },
        }),
      ),
    );
    const http = request(
      application(
        [
          (r, s, next) => {
            s.locals.user = users[Number(r.get("Authorization")!.slice(7))];
            next();
          },
        ],
        "http://127.0.0.1:3010",
      ),
    );
    const call = (
      who: number,
      method: "get" | "post" | "patch" | "delete",
      path: string,
      v = 0,
      data = {},
      token = crypto.randomUUID(),
    ) =>
      http[method]("/api" + path)
        .set("Authorization", "Bearer " + who)
        .set("If-Match", String(v))
        .set("Idempotency-Key", token)
        .send(data);
    const fields = {
      title: "Test",
      place: "Test",
      pic: 16,
      start: "2027-01-01",
      end: "2027-01-03",
      budget: 5000,
      zone: "UTC",
    };
    const path =
      "/trips/" +
      (await call(0, "post", "/trips", 0, fields).expect(200)).body.id;
    const other =
      "/trips/" +
      (await call(0, "post", "/trips", 0, fields).expect(200)).body.id;
    const history = "/ai/history";
    const chatId = crypto.randomUUID();
    const chat = history + "/" + chatId;
    const scope = "?trip=" + path.slice(7);
    const content = { turns: [{ question: "Places to visit", answer: "A beach" }],
      planning: "", proposal: null, notice: "" };
    await http.put("/api" + chat + scope).set("Authorization", "Bearer 0")
      .send({ revision: 0, content }).expect(200);
    await call(0, "get", history).expect(200, []);
    await call(1, "get", chat + scope).expect(404);
    await call(0, "get", chat + "?trip=" + other.slice(7)).expect(404);
    await http.put("/api" + chat + scope).set("Authorization", "Bearer 0")
      .send({ revision: 2, content }).expect(409);
    await call(0, "patch", chat + scope, 0, { title: "Beach ideas" }).expect(200);
    expect((await call(0, "get", history + scope + "&latest=1")).body.chat.title).toBe("Beach ideas");
    vi.mocked(sendInvitation).mockRejectedValueOnce(new Error("Provider offline"));
    const invitationResult = (
      await call(0, "post", other + "/invites", 1, {
        email: users[3].email,
        role: "Viewer",
      }).expect(200)
    ).body;
    const invite = invitationResult.id;
    expect(invitationResult.emailAccepted).toBe(false);
    expect(sendInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ id: invite, email: users[3].email }),
      expect.objectContaining({ title: fields.title }), users[0].name,
    );
    const revoke = other + "/invites/" + invite;
    await call(1, "delete", revoke, 2).expect(403);
    await call(0, "delete", revoke, 1).expect(409);
    await call(0, "delete", revoke, 2).expect(200);
    await call(3, "post", "/invites/accept", 0, { id: invite }).expect(404);
    expect((await call(0, "get", other)).body.version).toBe(3);
    expect(
      await db.audit.count({ where: { target: invite, action: "delete" } }),
    ).toBe(1);
    await call(1, "get", path).expect(403);
    for (const n of [1, 2]) {
      const { id } = (
        await call(0, "post", path + "/invites", 2 * n - 1, {
          email: users[n].email,
          role: n === 1 ? "Editor" : "Viewer",
        }).expect(200)
      ).body;
      await call(3, "post", "/invites/accept", 0, { id }).expect(404);
      await call(n, "post", "/invites/accept", 0, { id }).expect(200);
      await call(n, "get", history + scope).expect(200, []);
      await call(n, "get", chat + scope).expect(404);
      await call(n, "delete", chat + scope).expect(404);
      await call(n, "patch", chat + scope, 0, { title: "Changed" }).expect(404);
      await call(n, "post", "/invites/accept", 0, { id }).expect(404);
    }
    const expiredIds = [crypto.randomUUID(), crypto.randomUUID()];
    const week = 7 * 24 * 60 * 60 * 1000;
    await db.assistantChat.createMany({ data: expiredIds.map((id, i) => ({
      id, userId: users[0].id, tripId: i ? path.slice(7) : null,
      updated: new Date(Date.now() - week), title: "Expired", content,
    })) });
    await call(0, "get", history).expect(200, []);
    await call(0, "get", history + "/" + expiredIds[1] + scope).expect(404);
    await db.assistantChat.update({ where: { id: chatId }, data: { updated: new Date(Date.now() - week + 3600000) } });
    await http.put("/api" + chat + scope).set("Authorization", "Bearer 0")
      .send({ revision: 1, content }).expect(200);
    expect((await cleanupChats()).count).toBe(2);
    const refreshed = (await call(0, "get", chat + scope).expect(200)).body.chat;
    expect(Date.parse(refreshed.updated)).toBeGreaterThan(Date.now() - 60000);
    await call(0, "delete", chat + scope).expect(200);
    await call(0, "get", chat + scope).expect(404);
    const a = (await call(0, "get", path).expect(200)).body.myMemberId,
      b = (await call(1, "get", path)).body.myMemberId;
    await call(2, "post", path + "/checklists", 5, { title: "List" }).expect(
      403,
    );
    await call(1, "delete", path, 5).expect(403);
    const poll = { question: "Which day?", options: ["Friday", "Saturday"] };
    await call(2, "post", path + "/polls", 5, poll).expect(403);
    const polls = other + "/polls";
    const saved = (await call(0, "post", polls, 3, poll).expect(200)).body;
    await call(0, "patch", path + "/polls/" + saved.id, 5, {
      choice: 0,
    }).expect(400);
    await call(0, "patch", polls + "/" + saved.id, 4, { choice: 2 }).expect(
      400,
    );
    await call(1, "patch", polls + "/" + saved.id, 4, { choice: 1 }).expect(
      403,
    );
    const votes = await Promise.all(
      [0, 1].map((choice) =>
        call(0, "patch", polls + "/" + saved.id, 4, { choice }),
      ),
    );
    expect(votes.map((v) => v.status).sort()).toEqual([200, 409]);
    expect(await db.pollVote.count({ where: { pollId: saved.id } })).toBe(1);
    for (const choice of [0, 1])
      await call(0, "patch", polls + "/" + saved.id, 5, { choice }).expect(400);
    await call(0, "patch", polls + "/" + saved.id + "/details", 5, {
      ...poll, options: ["Monday", "Tuesday"],
    }).expect(409);
    for (const who of [1, 2]) {
      await call(who, "post", path + "/sharing", 5).expect(403);
      await call(who, "delete", path + "/sharing", 5).expect(403);
    }
    await http.get("/api/public-trip").expect(404);
    await http.post("/api/public-trip").expect(401);
    await http
      .get("/api/public-trip")
      .set("X-Trip-Link", "x".repeat(43))
      .expect(404);
    await call(0, "patch", path, 2, fields).expect(409);
    const expense = {
      title: "Meal",
      payer: a,
      amount: 101,
      date: fields.start,
      category: "Food",
      method: "Exact",
      weights: { [b]: 101 },
    };
    await call(0, "post", path + "/expenses", 5, {
      ...expense,
      amount: 99,
    }).expect(400);
    expect(await db.expense.count()).toBe(0);
    const key = crypto.randomUUID();
    const responses = await Promise.all(
      [1, 2].map(() =>
        call(0, "post", path + "/expenses", 5, expense, key).expect(200),
      ),
    );
    expect(responses[0].body).toEqual(responses[1].body);
    await call(
      0,
      "post",
      path + "/expenses",
      5,
      { ...expense, title: "changed" },
      key,
    ).expect(409);
    const alerts = async (n: number) =>
      (await call(n, "get", "/notifications").expect(200)).body;
    expect(await alerts(2)).toEqual([]);
    expect(await alerts(1)).toEqual([
        expect.objectContaining({
          msg: expect.stringContaining("a added expense"),
        }),
      ]);
    expect(await alerts(3)).toEqual([]);
    expect((await alerts(0)).map((n: { msg: string }) => n.msg).sort()).toEqual(
      [
        "Test · b accepted your invitation and joined the trip",
        "Test · c accepted your invitation and joined the trip",
      ],
    );
    const declined = (
      await call(0, "post", other + "/invites", 5, {
        email: users[3].email,
        role: "Viewer",
      }).expect(200)
    ).body.id;
    await call(3, "post", "/invites/decline", 0, { id: declined }).expect(200);
    await call(3, "post", "/invites/decline", 0, { id: declined }).expect(404);
    await call(3, "get", other).expect(403);
    expect((await alerts(0))[0].msg).toBe("Test · d declined your invitation");
    expect(await alerts(3)).toEqual([]);
    const cost = "/expenses/" + responses[0].body.id;
    await call(1, "delete", cost, 6).expect(403);
    await call(0, "delete", path + "/members/" + b, 6).expect(409);
    await call(1, "delete", path + "/leave", 6).expect(409);
    await call(1, "post", path + "/settlements", 6, {
      to: a,
      amount: 101,
      paymentMethod: "Other",
    }).expect(400);
    const payment = (
      await call(1, "post", path + "/settlements", 6, {
        to: a,
        amount: 101,
        paymentMethod: "UPI",
      }).expect(200)
    ).body;
    expect((await alerts(0))[0].msg).toContain(
      "b recorded a ₹1.01 repayment via UPI",
    );
    const confirm = "/settlements/" + payment.id + "/confirm";
    const excluded = (await call(2, "get", path).expect(200)).body;
    expect(excluded).toMatchObject({
      expenses: [], payments: [],
      summary: { spent: 0, suggestions: [], byCategory: {}, byDay: {} },
    });
    for (const resource of ["expenses", "settlements"])
      expect((await call(2, "get", path + "/" + resource).expect(200)).body).toEqual([]);
    for (const resource of ["balances", "budget"]) {
      const result = (await call(2, "get", path + "/" + resource).expect(200)).body;
      expect(result.net).toEqual({ [excluded.myMemberId]: 0 });
      expect(result.spent).toBe(0);
      expect(result.suggestions).toEqual([]);
    }
    for (const n of [0, 1]) {
      const visible = (await call(n, "get", path).expect(200)).body;
      expect(visible.expenses[0].title).toBe("Meal");
      expect(visible.payments[0].id).toBe(payment.id);
      expect(visible.summary.suggestions).toEqual([]);
      expect(visible.summary.net[b]).toBe(-101);
    }
    await call(1, "post", confirm, 7).expect(403);
    expect(
      (await Promise.all([1, 2].map(() => call(0, "post", confirm, 7))))
        .map((r) => r.status)
        .sort(),
    ).toEqual([200, 409]);
    await call(0, "delete", cost, 8).expect(409);
    expect((await call(0, "get", path + "/balances")).body.net[b]).toBe(0);
    expect((await alerts(1))[0].msg).toContain(
      "a confirmed a ₹1.01 repayment via UPI",
    );
    const list = (
      await call(1, "post", path + "/checklists", 8, {
        title: "Packing",
      }).expect(200)
    ).body;
    const item = (
      await call(1, "post", path + "/checklists/" + list.id + "/items", 9, {
        title: "Passport",
        who: "",
      }).expect(200)
    ).body;
    await call(2, "patch", "/items/" + item.id, 10, { title: "Edit", who: "" }).expect(403);
    await call(1, "patch", "/items/" + item.id, 10, { done: true }).expect(200);
    expect(
      (await alerts(0)).slice(0, 3).map((n: { msg: string }) => n.msg),
    ).toEqual([
      "Test · b completed checklist item “Passport”",
      "Test · b added checklist item “Passport”",
      "Test · b added checklist “Packing”",
    ]);
    expect(await alerts(1)).toHaveLength(2);
    expect(await alerts(2)).toHaveLength(0);
    await call(1, "delete", path + "/members/" + a, 11).expect(403);
    await call(0, "delete", path + "/members/" + a, 11).expect(403);
    await call(0, "delete", path + "/leave", 11).expect(403);
    await call(0, "delete", path + "/members/" + b, 11).expect(200);
    await call(1, "get", path).expect(403);
    expect(await alerts(1)).toEqual([
      expect.objectContaining({
        msg: "Test · a removed you from the trip",
        removedTripId: path.slice(7),
      }),
    ]);
    expect(await alerts(2)).toHaveLength(0);
    await call(2, "delete", path + "/leave", 12).expect(200);
    await call(2, "get", path).expect(403);
    expect((await alerts(0))[0].msg).toBe("Test · c left the trip");
    expect(await alerts(2)).toEqual([]);
    const again = (
      await call(0, "post", path + "/invites", 13, {
        email: users[1].email,
        role: "Editor",
      }).expect(200)
    ).body;
    await call(1, "post", "/invites/accept", 0, { id: again.id }).expect(200);
    await call(1, "get", path).expect(200);
    expect(await alerts(1)).toEqual([]);
    const activity = {
      date: "2027-01-01",
      start: "09:00",
      end: "10:00",
      title: "Museum",
      location: "",
      notes: "",
      cost: 0,
    };
    const stop = (
      await call(0, "post", path + "/activities", 15, activity).expect(200)
    ).body;
    await call(0, "patch", "/activities/" + stop.id, 16, {
      ...activity,
      title: "Gallery",
    }).expect(200);
    await call(0, "delete", "/activities/" + stop.id, 17).expect(200);
    expect((await alerts(1)).map((n: { msg: string }) => n.msg)).toEqual([
      "Test · a deleted itinerary activity “Gallery”",
      "Test · a updated itinerary activity “Gallery”",
      "Test · a added itinerary activity “Museum”",
    ]);
    await call(1, "patch", path, 18, { budget: 6000 }).expect(403);
    await call(0, "patch", path, 18, { budget: 6000 }).expect(200);
    await call(0, "patch", path, 19, { budget: 6000 }).expect(200);
    for (const n of [0, 1, 2, 3]) {
      const messages = (await alerts(n)).map((alert: { msg: string }) => alert.msg);
      expect(messages.filter((msg: string) => msg.includes("trip budget"))).toEqual(
        n === 1 ? ["Test · a updated the trip budget"] : [],
      );
    }
    await call(0, "patch", path, 20, { archived: true }).expect(200);
    await call(0, "patch", path, 21, fields).expect(409);
    await call(0, "delete", path, 21).expect(200);
    expect(await alerts(1)).toEqual([]);
    await call(0, "get", path).expect(404);

    const tasks = "/trips/" + (await call(0, "post", "/trips", 0, fields)).body.id;
    for (const n of [1, 2]) {
      const invitation = await call(0, "post", tasks + "/invites", 2 * n - 1, {
        email: users[n].email,
        role: n === 1 ? "Editor" : "Viewer",
      }).expect(200);
      await call(n, "post", "/invites/accept", 0, { id: invitation.body.id }).expect(200);
    }
    const viewer = (await call(2, "get", tasks)).body.myMemberId;
    await call(0, "post", tasks + "/checklists", 5, {
      title: "Invalid assignment", items: [{ title: "Passport", who: crypto.randomUUID() }],
    }).expect(400);
    const packing = await call(0, "post", tasks + "/checklists", 5, { title: "Packing" }).expect(200);
    const assigned = await call(0, "post", tasks + "/checklists/" + packing.body.id + "/items", 6, {
      title: "Medicines", who: viewer,
    }).expect(200);
    const taskPath = "/items/" + assigned.body.id;
    const checklistAlerts = async (n: number) =>
      (await alerts(n)).filter((alert: { msg: string }) => alert.msg.includes("checklist"))
        .map((alert: { msg: string }) => alert.msg);
    const additions = [
      "Test · a added checklist item “Medicines”",
      "Test · a added checklist “Packing”",
    ];
    for (const n of [1, 2]) expect(await checklistAlerts(n)).toEqual(additions);
    for (const n of [0, 1]) {
      await call(n, "patch", taskPath, 7, { done: true }).expect(403);
    }
    await call(2, "patch", taskPath, 7, { title: "Edit", who: viewer }).expect(403);
    await call(2, "patch", taskPath, 7, { done: true }).expect(200);
    await call(0, "patch", taskPath, 8, { done: false }).expect(403);
    await call(2, "patch", taskPath, 8, { done: false }).expect(409);
    await call(2, "patch", taskPath, 8, { done: true }).expect(409);
    expect(await checklistAlerts(0)).toEqual([
      "Test · c completed checklist item “Medicines”",
    ]);
    for (const n of [1, 2]) expect(await checklistAlerts(n)).toEqual(additions);
    const another = await call(0, "post", tasks + "/checklists/" + packing.body.id + "/items", 8, {
      title: "Tickets", who: "",
    }).expect(200);
    await call(0, "patch", taskPath, 9, { title: "Medicines", who: "" }).expect(200);
    await call(0, "patch", taskPath, 10, { done: false }).expect(409);
    const before = await Promise.all([1, 2].map(checklistAlerts));
    await call(0, "patch", "/items/" + another.body.id, 10, { done: true }).expect(200);
    expect(await Promise.all([1, 2].map(checklistAlerts))).toEqual(before);
    const ownerId = (await call(0, "get", tasks)).body.myMemberId;
    const bill = { ...expense, payer: ownerId, weights: { [viewer]: 101 } };
    await call(2, "post", tasks + "/expenses", 11, bill).expect(403);
    await call(0, "post", tasks + "/expenses", 11, bill).expect(200);
    const record = { to: ownerId, amount: 101, paymentMethod: "UPI" };
    const sent = await call(2, "post", tasks + "/settlements", 12, record).expect(200);
    for (const action of ["cancel", "reject", "confirm"]) {
      await call(2, "post", "/settlements/" + sent.body.id + "/" + action, 13).expect(403);
    }
    await call(0, "post", "/settlements/" + sent.body.id + "/confirm", 13).expect(200);
    expect((await call(2, "get", tasks + "/balances")).body.net[viewer]).toBe(0);
    // Same owner, two distinct bills. Only one member has repaid.
    const editorId = (await call(1, "get", tasks).expect(200)).body.myMemberId;
    await call(0, "post", tasks + "/expenses", 14, {
      ...bill, title: "Taxi", weights: { [editorId]: 101 },
    }).expect(200);
    const editorTrip = (await call(1, "get", tasks).expect(200)).body;
    expect(editorTrip.expenses).toMatchObject([{ title: "Taxi" }]);
    expect(editorTrip.payments).toEqual([]);
    expect(editorTrip.summary.suggestions).toEqual([
      { from: editorId, to: ownerId, amount: 101 },
    ]);
    const viewerTrip = (await call(2, "get", tasks).expect(200)).body;
    expect(viewerTrip.expenses).toMatchObject([{ title: "Meal" }]);
    expect(viewerTrip.payments).toMatchObject([{ id: sent.body.id, state: "Confirmed" }]);
    expect(viewerTrip.summary.suggestions).toEqual([]);
    const ownerTrip = (await call(0, "get", tasks).expect(200)).body;
    expect(ownerTrip.expenses).toHaveLength(2);
    expect(ownerTrip.payments).toHaveLength(1);

    // Owner owes editor ₹50, viewer owes owner ₹30. Pay the editor directly.
    await call(0, "patch", "/expenses/" + editorTrip.expenses[0].id, 15, {
      ...bill, payer: editorId, amount: 5000, weights: { [ownerId]: 5000 },
    }).expect(200);
    await call(0, "post", tasks + "/expenses", 16, {
      ...bill, title: "Ride", amount: 3000, weights: { [viewer]: 3000 },
    }).expect(200);
    const balances = async (n: number) =>
      (await call(n, "get", tasks + "/balances").expect(200)).body;
    const direct = { from: viewer, to: editorId, amount: 3000 };
    const remainder = { from: ownerId, to: editorId, amount: 2000 };
    expect(ownerTrip.autoManagePayments).toBe(false);
    expect((await balances(2)).suggestions).toEqual([{ from: viewer, to: ownerId, amount: 3000 }]);
    expect((await balances(1)).suggestions).toEqual([{ from: ownerId, to: editorId, amount: 5000 }]);
    await call(2, "post", tasks + "/settlements", 17, {
      ...record, to: editorId, amount: 3000,
    }).expect(409);
    await call(1, "patch", tasks, 17, { autoManagePayments: true }).expect(403);
    await call(0, "patch", tasks, 17, { autoManagePayments: true }).expect(200);
    expect((await balances(0)).suggestions).toEqual([direct, remainder]);
    expect((await balances(2)).suggestions).toEqual([direct]);
    const first = await call(2, "post", tasks + "/settlements", 18, {
      ...record, to: editorId, amount: 3000,
    }).expect(200);
    await call(0, "patch", tasks, 19, { autoManagePayments: false }).expect(409);
    for (const n of [0, 1])
      expect((await alerts(n))[0].msg).toContain("c recorded a ₹30 repayment via UPI");
    expect((await balances(0)).suggestions).toEqual([remainder]);
    const second = await call(0, "post", tasks + "/settlements", 19, {
      to: editorId, amount: 2000, paymentMethod: "Cash",
    }).expect(200);
    await call(1, "post", "/settlements/" + first.body.id + "/confirm", 20).expect(200);
    expect((await alerts(0))[0].msg).toContain("b confirmed a ₹30 repayment via UPI");
    expect(JSON.stringify(await alerts(2))).not.toContain("₹20 repayment via Cash");
    await call(1, "post", "/settlements/" + second.body.id + "/confirm", 21).expect(200);
    expect((await balances(0)).net).toEqual({ [ownerId]: 0, [editorId]: 0, [viewer]: 0 });
    expect((await balances(2)).suggestions).toEqual([]);
    const addTask = tasks + "/checklists/" + packing.body.id + "/items";
    const targeted = await call(1, "post", addTask, 22, {
      title: "Camera", who: viewer,
    }).expect(200);
    expect((await checklistAlerts(2))[0]).toContain("b added checklist item “Camera”");
    await call(2, "patch", "/items/" + targeted.body.id, 23, { done: true }).expect(200);
    for (const n of [0, 1])
      expect((await checklistAlerts(n))[0]).toContain("c completed checklist item “Camera”");
    await call(1, "post", addTask, 24, { title: "Keys", who: ownerId }).expect(200);
    expect((await checklistAlerts(2)).join()).not.toContain("Keys");
    const bus = await call(1, "post", tasks + "/expenses", 25, {
      ...bill, payer: editorId, title: "Bus",
    }).expect(200);
    expect((await alerts(2))[0].msg).toContain("b added expense “Bus”");
    const legacy = await db.audit.create({
      data: {
        tripId: ownerTrip.id, actorId: editorId, action: "post",
        entity: "expenses", target: bus.body.id,
        summary: { title: "Bus", recipients: [ownerId] },
      },
    });
    expect(await alerts(2)).toContainEqual(expect.objectContaining({ id: legacy.id }));
    await call(1, "post", tasks + "/expenses", 26, {
      ...bill, payer: editorId, title: "Lunch", weights: { [ownerId]: 101 },
    }).expect(200);
    expect(JSON.stringify(await alerts(2))).not.toContain("Lunch");
    const editorPoll = await call(1, "post", tasks + "/polls", 27, {
      question: "Train or bus?", options: ["Train", "Bus"],
    }).expect(200);
    await call(2, "patch", tasks + "/polls/" + editorPoll.body.id, 28, { choice: 1 }).expect(200);
    expect((await alerts(1))[0].msg).toContain("c voted in poll");
    await call(0, "patch", tasks, 29, { autoManagePayments: false }).expect(200);
    const personal = "/items/" + another.body.id;
    const packingFor = async (n: number) => (await call(n, "get", tasks).expect(200)).body.lists[0];
    expect((await packingFor(2)).items).toContainEqual(expect.objectContaining({ id: another.body.id, done: false }));
    await call(2, "patch", personal, 30, { done: true }).expect(200);
    await call(2, "patch", personal, 31, { done: true }).expect(409);
    await call(2, "patch", personal, 31, { done: false }).expect(409);
    expect((await packingFor(2)).items).toContainEqual(expect.objectContaining({ id: another.body.id, done: true }));
    const editorList = await packingFor(1);
    expect(editorList.progress).toBeUndefined();
    expect(editorList.items).toContainEqual(expect.objectContaining({ id: another.body.id, done: false }));
    expect((await packingFor(0)).progress).toEqual(expect.arrayContaining([
      { memberId: viewer, done: 1, total: 2 },
      { memberId: ownerId, done: 1, total: 2 },
      { memberId: editorId, done: 0, total: 2 },
    ]));
    expect((await balances(0)).suggestions).toHaveLength(2);
    expect((await balances(2)).suggestions).toEqual([{ from: viewer, to: editorId, amount: 101 }]);
  }, 30000);
});
