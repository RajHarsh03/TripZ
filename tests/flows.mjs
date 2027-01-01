import { start } from "./harness.mjs";
const harness = await start();
import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
p.setDefaultTimeout(6000);
const queryWarnings = [];
p.on("console", (message) => {
  if (message.text().includes("No queryFn was passed"))
    queryWarnings.push(message.text());
});
const click = (name, root = p) =>
  root.getByRole("button", { name, exact: true }).first().click();
const modal = p.getByRole("dialog");
async function checkFloatingChat() {
  await expect(modal).toBeVisible();
  const { width, height } = p.viewportSize();
  const box = await modal.boundingBox();
  expect(box.width).toBeLessThanOrEqual(405);
  expect(box.height).toBeLessThan(height * 0.85);
  expect(width - box.x - box.width).toBeLessThan(30);
  expect(height - box.y - box.height).toBeLessThan(30);
}
const checkEdit = async (item) => {
  await click("Edit " + item);
  await expect(
    modal.getByRole("button", { name: "Save changes" }),
  ).toBeVisible();
  await expect(modal.getByRole("button", { name: /^Delete/i })).toHaveCount(0);
  await click("Cancel", modal);
  await modal.waitFor({ state: "hidden" });
};
const submit = async (name) => {
  await click(name, modal);
  await modal.waitFor({ state: "hidden" });
};
const field = (label, v) => modal.getByLabel(label, { exact: true }).fill(v);
const tab = async (name) => {
  await p.getByRole("combobox", { name: "Trip section", exact: true }).click();
  await p.getByRole("option", { name: name, exact: true }).click();
  await p
    .locator("aside [aria-current]")
    .filter({ hasText: name })
    .waitFor({ state: "attached" });
};
let joined = false;
const account = async (name) => {
  await p.goto(
    harness.url(name) +
      (name === "Riya" && !joined ? "" : new URL(p.url()).hash),
  );
};
const see = (text) => p.getByText(text, { exact: true }).first().waitFor();
const shot = async (name) => {
  await p.screenshot({ path: ".review/" + name + ".jpg" });
};
p.on("response", (r) => {
  if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
});
p.on("pageerror", (e) => console.log("page error", e.message));
try {
  const tripsUrl = "**/api/trips?*";
  const pendingTrips = Promise.withResolvers();
  await p.route(tripsUrl, async (route) => {
    await pendingTrips.promise;
    await route.continue();
  });
  await p.goto(harness.url("Arjun"));
  await expect(p.getByRole("heading", { name: "My trips" })).toBeVisible();
  await expect(p.locator(".tripPlaceholder")).toBeVisible();
  const header = p.locator(".workspacePage > header");
  await expect(header.locator("nav button")).toHaveCount(2);
  await expect(header.locator(".avatar")).toBeVisible();
  const headerHeight = await header.evaluate(el => el.offsetHeight);
  const checkDashboardLoading = async (phone) => {
    for (const selector of [".titleStub", ".countdown", ".avatars", ".cardStub"]) {
      await expect(p.locator(".pendingTrips " + selector).first()).toBeVisible();
    }
    for (const name of ["New trip", "Refresh trips", "Notifications", "Plan with AI", "Upcoming", "Past", "Archived", "Grid view", "List view"])
      await expect(p.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(p.getByPlaceholder("Search trips")).toBeVisible();
    await expect(p.locator(".aiLaunch")).toHaveCSS("position", phone ? "fixed" : "static");
    await expect(p.locator(".aiLaunch")).toHaveCSS("opacity", "1");
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  };
  await checkDashboardLoading(true);
  await p.setViewportSize({ width: 1360, height: 844 });
  await checkDashboardLoading(false);
  const desktopHeight = await header.evaluate(el => el.offsetHeight);
  await p.setViewportSize({ width: 390, height: 844 });
  await expect(p.locator("body")).not.toContainText("No trips yet");
  pendingTrips.resolve();
  await see("No trips yet");
  await expect(p.locator(".pendingTrips")).toHaveCount(0);
  expect(await p.locator(".workspacePage > header").evaluate(el => el.offsetHeight)).toBe(headerHeight);
  await p.setViewportSize({ width: 1360, height: 844 });
  expect(await p.locator(".workspacePage > header").evaluate(el => el.offsetHeight)).toBe(desktopHeight);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.unroute(tripsUrl);
  await p.route(tripsUrl, (route) =>
    route.fulfill({
      status: 502,
      contentType: "text/html",
      body: "Internal server error",
    }),
  );
  await p.goto(harness.url("Arjun"));
  await see("Connection interrupted");
  await expect(p.getByText(/retry automatically/)).toBeVisible();
  await expect(p.locator("body")).not.toContainText("API unavailable");
  await p.unroute(tripsUrl);
  await click("Retry now");
  await see("No trips yet");
  let failuresLeft = 2;
  await p.route(tripsUrl, route => failuresLeft-- > 0
    ? route.fulfill({ status: 503, json: { error: "Unavailable" } })
    : route.continue());
  await p.goto(harness.url("Arjun"));
  await see("Connection interrupted");
  await expect(p.getByText("No trips yet")).toBeVisible({ timeout: 15000 });
  await p.unroute(tripsUrl);
  await click("Account and travelers");
  await expect(p.locator(".profileDetails")).toContainText("Arjun Mehta");
  await expect(p.locator(".profileDetails")).toContainText("arjun@example.com");
  await expect(p.getByRole("menuitem", { name: "Refresh trips" })).toHaveCount(
    0,
  );
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1360, height: 844 });
  await click("Refresh trips");
  await expect(p.locator(".toast")).toHaveText("Trips refreshed");
  await expect(p.locator(".toast")).toHaveCSS(
    "background-color",
    "rgb(255, 240, 231)",
  );
  await click("Dismiss", p.locator(".toast"));
  await expect(p.locator(".toast")).toHaveCount(0);
  await click("Notifications");
  await expect(p.locator(".noticeEntry")).toHaveCount(0);
  await see("You’re all caught up.");
  await p.keyboard.press("Escape");
  for (const width of [390, 1360]) {
    await p.setViewportSize({ width, height: 360 });
    await p.evaluate(() => window.scrollTo(0, 200));
    expect(await p.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    const nav = p.locator(".workspacePage > header");
    await expect(p.locator(".workspacePage")).toHaveCSS(
      "background-size",
      "46px 46px",
    );
    await expect(nav).toHaveCSS("background-size", "46px 46px");
    await expect(nav).toHaveCSS("border-bottom-width", "0px");
    await expect(nav).toHaveCSS("position", "sticky");
    expect((await nav.boundingBox()).y).toBe(0);
    await p.evaluate(() => window.scrollTo(0, 0));
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await click("New trip");
  await modal.getByRole("combobox", { name: "Time zone" }).click();
  await p.getByRole("option", { name: "UTC", exact: true }).click();
  await expect(modal.getByRole("combobox", { name: "Time zone" })).toHaveText(
    "UTC",
  );
  await field("Trip name", "Tea trails");
  await field("Destination", "Munnar");
  await field("Start date", "2035-05-10");
  await field("End date", "2035-05-12");
  await field("Budget (₹)", "5000");
  await shot("new");
  await submit("Create trip");
  await see("Tea trails");
  const dashboardNav = p.locator(".workspacePage > header nav");
  await expect(dashboardNav).toHaveCount(0);
  await expect(p.getByRole("button", { name: "Notifications" })).toBeVisible();
  await click("All trips");
  await expect(dashboardNav).toContainText("My trips");
  await expect(dashboardNav).toContainText("Invitations");
  await click("Tea trails options");
  await expect(p.getByRole("menuitem", { name: "Delete trip" })).toHaveCount(0);
  await p.getByRole("menuitem", { name: "Open trip" }).click();
  await click("Edit trip");
  await field("Destination", "Munnar Hills");
  await submit("Save changes");
  await tab("Budget");
  await click("Update budget");
  await field("Budget (₹)", "6000");
  await submit("Save changes");
  await tab("Overview");
  await click("Edit trip");
  await expect(modal.getByLabel("Budget (₹)")).toHaveValue("6000");
  await expect(modal.getByLabel("Destination")).toHaveValue("Munnar Hills");
  await click("Cancel", modal);
  await tab("Members");
  await click("Invite");
  await field("Email address", "riya@example.com");
  await submit("Create invitation");
  const invitee = await browser.newPage();
  await invitee.goto(harness.url("Riya"));
  await click("Notifications", invitee);
  await click("1 pending invitation", invitee);
  await click("Decline", invitee);
  await expect(p.getByText("No pending invitations.")).toBeVisible({
    timeout: 12000,
  });
  await click("Notifications");
  await expect(p.locator(".notifications")).toContainText(
    "Riya Shah declined your invitation",
    { timeout: 10000 },
  );
  await p.keyboard.press("Escape");
  await invitee.close();
  await click("Invite");
  await field("Email address", "riya@example.com");
  await submit("Create invitation");
  const inviter = await browser.newPage();
  await inviter.goto(p.url());
  await expect(inviter.getByText("riya@example.com").first()).toBeVisible();
  await account("Riya");
  await click("Notifications");
  await click("1 pending invitation");
  const invitation = modal.locator(".inviteCard");
  await expect(invitation).toContainText("Munnar Hills");
  await expect(invitation).toContainText("Editor");
  for (const width of [320, 1360, 390]) {
    await p.setViewportSize({ width, height: 844 });
    await invitation.screenshot({
      path: ".review/invitation-" + width + ".png",
    });
    expect(
      await invitation.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }
  await submit("Accept invitation");
  await expect(
    inviter.getByRole("combobox", { name: "Role for Riya Shah" }),
  ).toBeVisible({ timeout: 12000 });
  await click("Notifications", inviter);
  await expect(inviter.locator(".notifications")).toContainText(
    "Riya Shah accepted your invitation",
    { timeout: 10000 },
  );
  await inviter.close();
  joined = true;
  await tab("Itinerary");
  await click("Add activity");
  await field("Activity", "Garden tour");
  await submit("Add activity");
  await click("Add activity");
  await field("Activity", "Walk");
  await submit("Add activity");
  await see("Overlapping times");
  await checkEdit("activity");
  await click("Calendar");
  await click("Day plan");
  await tab("Checklists");
  const owner = await browser.newPage();
  const initialFeed = owner.waitForResponse((r) =>
    r.url().endsWith("/api/notifications"),
  );
  await owner.goto(harness.url("Arjun") + new URL(p.url()).hash);
  await initialFeed;
  await click("New list");
  await field("List name", "Carry-on");
  await submit("Create list");
  await expect(owner.locator(".toast")).toContainText(
    "Riya Shah added checklist",
    { timeout: 12000 },
  );
  await owner.reload();
  await click("New list", owner);
  await owner.getByLabel("List name").fill("Documents");
  await click("Create list", owner);
  await expect(p.locator(".notificationBell span")).toBeVisible({
    timeout: 12000,
  });
  await click("Notifications");
  await expect(p.locator(".notifications")).toContainText(
    "Arjun Mehta added checklist",
  );
  await p.keyboard.press("Escape");
  await owner.close();
  await p.reload();
  await click("Add item", p.locator(".tasks").filter({ hasText: "Carry-on" }));
  await field("Task", "Socks");
  await submit("Add task");
  await p.getByRole("checkbox").click();
  await p.locator("s").waitFor();
  await expect(p.getByRole("checkbox")).toBeDisabled();
  await checkEdit("task");
  await see("100%");
  await click("Checklist options for Carry-on");
  await p.getByRole("menuitem", { name: "Rename" }).click();
  await field("List name", "Cabin bag");
  await submit("Rename");
  await see("Cabin bag");
  await click("New list");
  await field("List name", "Travel documents");
  await submit("Create list");
  const cards = p.locator(".checklistGrid > .tasks");
  await expect(cards).toHaveCount(3);
  await expect.poll(async () => new Set((await cards.evaluateAll(nodes =>
    nodes.map(n => n.getBoundingClientRect().left)))).size).toBe(1);
  await p.setViewportSize({ width: 1360, height: 844 });
  const sizing = await p.addStyleTag({ content: ".checklistGrid { max-width: 880px } .tasks:nth-child(2) { min-height: 650px }" });
  await expect.poll(async () => cards.evaluateAll(nodes => {
    const [a, b, c] = nodes.map(n => n.getBoundingClientRect());
    return a.left === c.left && a.top === b.top && b.left > a.left &&
      c.top - a.bottom >= 21 && c.top - a.bottom < 25;
  })).toBe(true);
  console.log("PASS checklist columns pack below shorter cards");
  await sizing.evaluate(style => style.remove());
  await p.setViewportSize({ width: 390, height: 844 });
  await click("Checklist options for Cabin bag");
  await p.getByRole("menuitem", { name: "Delete checklist" }).click();
  await click("Cancel", modal);
  await see("Socks");
  await click("Checklist options for Cabin bag");
  await p.getByRole("menuitem", { name: "Delete checklist" }).click();
  await submit("Delete");
  await expect(p.getByText("Cabin bag", { exact: true })).toHaveCount(0);
  await expect(p.getByText("Socks", { exact: true })).toHaveCount(0);
  await tab("Bookings");
  await click("Add booking");
  await field("Provider", "Tea guesthouse");
  await field("Booking reference", "TX48");
  await submit("Add booking");
  await see("Tea guesthouse · TX48");
  await checkEdit("booking");
  await tab("Expenses");
  await click("Add expense");
  await field("Expense name", "Lunch");
  await field("Amount (₹)", "100.01");
  await click("Exact");
  await field("Arjun Mehta Exact", "30");
  await field("Riya Shah Exact", "70.01");
  await shot("split");
  await submit("Add expense");
  await see("Lunch");
  const trash = p.getByRole("button", { name: "Delete expense", exact: true });
  await p.setViewportSize({ width: 1360, height: 850 });
  await p.mouse.move(1, 1);
  await expect(trash).toHaveCSS("opacity", "0");
  await p.locator(".cost summary").focus();
  await p.keyboard.press("Tab");
  await expect(trash).toBeFocused();
  await expect(trash).toHaveCSS("opacity", "1");
  await trash.evaluate((el) => el.blur());
  await p.locator(".cost summary").hover();
  await expect(trash).toHaveCSS("opacity", "1");
  await trash.click();
  await expect(p.getByRole("dialog")).toContainText("Delete expense?");
  await click("Cancel");
  await expect(p.locator(".cost[open]")).toHaveCount(0);
  await p.locator(".cost summary strong").first().click();
  await p.mouse.move(1, 1);
  await expect(trash).toHaveCSS("opacity", "0");
  await p.setViewportSize({ width: 390, height: 844 });
  await checkEdit("expense");
  await click("Balances", p.locator(".content"));
  await see("Gets back ₹30");
  await account("Arjun");
  await click("Notifications");
  await expect(p.locator(".notifications")).toContainText(
    "Riya Shah added expense",
  );
  await expect(p.locator(".notifications")).toContainText(
    "Riya Shah added booking",
  );
  await click("Clear all");
  await see("You’re all caught up.");
  await p.keyboard.press("Escape");
  const recipient = await browser.newPage();
  await recipient.goto(harness.url("Riya") + new URL(p.url()).hash);
  await expect(
    recipient.getByText("Gets back ₹30", { exact: true }),
  ).toBeVisible();
  await click("Record payment");
  await modal.getByRole("combobox", { name: "Payment method" }).click();
  await p.getByRole("option", { name: "Cash" }).click();
  await submit("Send for confirmation");
  await expect(recipient.getByText("₹30 · Cash · Pending")).toBeVisible({
    timeout: 12000,
  });
  await click("Notifications", recipient);
  await expect(recipient.locator(".notifications")).toContainText(
    "recorded a ₹30 repayment via Cash",
  );
  await recipient.keyboard.press("Escape");
  await click("Confirm", recipient);
  await click("Confirm repayment", recipient.getByRole("dialog"));
  await expect(p.getByText("₹30 · Cash · Confirmed")).toBeVisible({
    timeout: 12000,
  });
  await click("Notifications");
  await expect(p.locator(".notifications")).toContainText(
    "confirmed a ₹30 repayment via Cash",
  );
  await p.keyboard.press("Escape");
  await recipient.close();
  await account("Riya");
  await see("You’re settled up.");
  await tab("Polls");
  await click("Create poll");
  await field("Question", "Take the train?");
  await submit("Create poll");
  let releaseVote;
  const pendingVote = new Promise((resolve) => {
    releaseVote = resolve;
  });
  await p.route(
    "**/polls/*",
    async (route) => {
      await pendingVote;
      await route.fulfill({
        status: 503,
        json: { error: "Service unavailable" },
      });
    },
    { times: 1 },
  );
  await click("Yes");
  await see("1 vote · You voted Yes");
  releaseVote();
  await see("0 votes");
  const savedVote = p.waitForResponse(r => r.url().includes("/polls/") && r.request().method() === "PATCH" && r.ok());
  await click("Yes");
  await savedVote;
  await expect(
    p.getByRole("button", { name: "Yes", exact: true }),
  ).toBeDisabled();
  await expect(p.locator(".toast")).toHaveCount(0);
  await see("1 vote · You voted Yes");
  await click("Edit poll");
  await field("Question", "Take the morning train?");
  await submit("Save changes");
  await see("1 vote · You voted Yes");
  const pollCard = p
    .locator("article.panel")
    .filter({ hasText: "Take the morning train?" });
  const removePoll = pollCard.getByRole("button", { name: "Delete poll" });
  await p.mouse.move(1, 1);
  await expect(removePoll).toHaveCSS("opacity", "0");
  await pollCard.hover();
  await expect(removePoll).toHaveCSS("opacity", "1");
  await removePoll.click();
  await click("Cancel", modal);
  await expect(
    pollCard.locator('.pollChoice[aria-pressed="true"] .pollTrack span'),
  ).toHaveCSS("background-color", "rgb(255, 137, 89)");
  for (const width of [390, 1360]) {
    await p.setViewportSize({ width, height: 844 });
    await pollCard.screenshot({ path: ".review/poll-" + width + ".png" });
    expect(
      await pollCard.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await expect(p.getByRole("button", { name: "No", exact: true })).toBeDisabled();
  await see("1 vote · You voted Yes");
  await account("Arjun");
  await click("Yes");
  await see("2 votes · You voted Yes");
  await account("Riya");
  await see("2 votes · You voted Yes");
  await click("Create poll");
  await field("Question", "Which day?");
  await field("Option 1", "Friday");
  await field("Option 2", "Saturday");
  await click("Add option", modal);
  await field("Option 3", "Sunday");
  await submit("Create poll");
  await tab("Budget");
  await expect(p.getByRole("button", { name: "Update budget" })).toHaveCount(0);
  await see("₹100.01");
  await account("Arjun");
  await tab("Members");
  await p
    .getByRole("combobox", { name: "Role for Riya Shah", exact: true })
    .click();
  await shot("role-dropdown");
  await p.getByRole("option", { name: "Viewer", exact: true }).click();
  await expect(
    p.getByRole("combobox", { name: "Role for Riya Shah" }),
  ).toHaveText("Viewer");
  await expect(p.locator(".toast")).toHaveCount(0);
  await account("Riya");
  await p.locator(".content").waitFor();
  await expect(p.locator(".content")).not.toContainText("Viewer access");
  await tab("Polls");
  await see("Take the morning train?");
  await expect(
    p.getByRole("button", { name: /^(Edit|Delete) poll$/ }),
  ).toHaveCount(0);
  await expect(p.getByRole("button", { name: "Create poll" })).toHaveCount(0);
  await click("Sunday");
  await see("1 vote · You voted Sunday");
  await expect(p.getByRole("button", { name: "Friday", exact: true })).toBeDisabled();
  await p.reload();
  await see("1 vote · You voted Sunday");
  await expect(p.getByRole("button", { name: "Friday", exact: true })).toBeDisabled();
  await tab("Expenses");
  await expect(p.getByText("Add expense")).toHaveCount(0);
  await account("Arjun");
  await click("Add expense");
  await field("Expense name", "Taxi");
  await field("Amount (₹)", "40");
  await submit("Add expense");
  await see("Taxi");
  await account("Riya");
  await click("Balances", p.locator(".content"));
  await expect(p.locator(".content")).not.toContainText("Viewer access");
  await click("Record payment");
  const method = modal.getByRole("combobox", { name: "Payment method" });
  await expect(method).toHaveText("UPI");
  await method.click();
  await p.getByRole("option", { name: "Cash" }).click();
  await submit("Send for confirmation");
  await see("₹20 · Cash · Pending");
  await expect(p.getByRole("button", { name: /^(Confirm|Reject|Cancel)$/ })).toHaveCount(0);
  await account("Arjun");
  await click("Confirm");
  await submit("Confirm repayment");
  await see("₹20 · Cash · Confirmed");
  await account("Riya");
  await tab("Settings");
  await click("Leave trip");
  await click("Cancel", modal);
  await account("Arjun");
  await click("Notifications");
  await expect(p.locator(".notifications")).toContainText(
    "Riya Shah voted in poll",
  );
  await p.keyboard.press("Escape");
  await tab("Members");
  await click("Remove");
  await click("Cancel", modal);
  await tab("Polls");
  await pollCard.hover();
  await removePoll.click();
  await submit("Delete");
  await expect(pollCard).toHaveCount(0);
  await tab("Settings");
  const history = p.locator(".activityHistory .line");
  await expect(history).toHaveCount(5);
  await click("View more");
  await expect(history).toHaveCount(10);
  await click("View more");
  await expect(history).toHaveCount(15);
  await expect(p.locator(".activityHistory")).not.toContainText("patch polls");
  const toggle = p.getByRole("switch", { name: "Allow public view" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  const link = p.getByLabel("Public trip link");
  await expect(link).toBeVisible();
  const url = await link.inputValue();
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const response = guest.waitForResponse((r) =>
    r.url().endsWith("/api/public-trip"),
  );
  await guest.goto(url);
  const shared = await (await response).json();
  expect(Object.keys(shared).sort()).toEqual([
    "days",
    "end",
    "pic",
    "place",
    "start",
    "title",
    "zone",
  ]);
  expect(Object.keys(shared.days[0].activities[0]).sort()).toEqual([
    "end",
    "location",
    "start",
    "title",
  ]);
  await expect(guest.getByText("Garden tour")).toBeVisible();
  await expect(guest.getByText("Lunch")).toHaveCount(0);
  await expect(guest.locator(".shareDays li")).toHaveCount(3);
  await expect(
    guest.getByText("No activities planned for this day.").first(),
  ).toBeVisible();
  for (const width of [390, 1360]) {
    await guest.setViewportSize({ width, height: 844 });
    expect(
      await guest.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await guest.screenshot({
      path: ".review/share-" + width + ".png",
      fullPage: true,
    });
  }
  await toggle.click();
  await expect(link).toHaveCount(0);
  await guest.reload();
  await expect(guest.getByText(/Private trip/)).toBeVisible();
  await toggle.click();
  await expect(link).toBeVisible();
  const secondUrl = await link.inputValue();
  expect(secondUrl).not.toBe(url);
  const settingsUrl = p.url();
  await account("Riya");
  await click("Leave trip");
  await submit("Leave trip");
  await expect(p.getByRole("heading", { name: "My trips" })).toBeVisible();
  await p.goto(settingsUrl);
  await click("Notifications");
  await expect(p.locator(".notifications")).toContainText(
    "Riya Shah left the trip",
  );
  await p.keyboard.press("Escape");
  await tab("Members");
  await click("Invite");
  await field("Email address", "riya@example.com");
  await submit("Create invitation");
  await p.goto(harness.url("Riya"));
  await click("Notifications");
  await click("1 pending invitation");
  await submit("Accept invitation");
  const memberPage = await browser.newPage();
  await memberPage.goto(p.url());
  await expect(
    memberPage.getByRole("heading", { name: "Tea trails" }).first(),
  ).toBeVisible();
  await p.goto(settingsUrl);
  await tab("Members");
  await click("Remove");
  await submit("Remove member");
  await expect(
    memberPage.getByRole("heading", { name: "My trips" }),
  ).toBeVisible({ timeout: 12000 });
  await click("Notifications", memberPage);
  await expect(memberPage.locator(".notifications")).toContainText(
    "Arjun Mehta removed you from the trip",
  );
  await memberPage.close();
  await tab("Settings");
  await click("Archive trip");
  await submit("Archive trip");
  await guest.goto(secondUrl);
  await expect(guest.getByText(/Private trip/)).toBeVisible();
  await guest.close();
  await click("Archived");
  await see("Tea trails");
  await p.reload();
  await click("Archived");
  await see("Tea trails");
  expect(queryWarnings).toEqual([]);
  console.log("PASS mobile workspace flows and persistence");
  const draft = {
    title: "Coast", place: "Goa", start: "2031-01-10", end: "2031-01-15",
    zone: "Asia/Kolkata", budget: "40000",
  };
  await p.route("**/api/ai/chat", route => route.fulfill({
    contentType: "application/x-ndjson",
    body: JSON.stringify({ done: true, draft: route.request().postDataJSON().message.includes("Coast escape")
      ? { ...draft, title: "Coast escape" } : draft }) + "\n",
  }));
  let creates = 0;
  p.on("request", req => {
    if (req.method() === "POST" && new URL(req.url()).pathname === "/api/trips") creates++;
  });
  await click("Plan with AI");
  await checkFloatingChat();
  await click("Create a new trip");
  await expect(modal.getByText(/₹40,000/)).toBeVisible();
  await click("Discard", modal);
  await see("Draft discarded.");
  await click("Recent chats", modal);
  await click("Delete Create a new trip", modal);
  const deleting = p.waitForRequest(req => req.method() === "DELETE" && req.url().includes("/api/ai/history/"));
  const releaseDelete = Promise.withResolvers();
  await p.route("**/api/ai/history/*", async route => {
    if (route.request().method() === "DELETE") {
      await releaseDelete.promise;
    }
    await route.continue();
  });
  await click("Delete", modal);
  await deleting;
  await click("Close assistant");
  await click("Plan with AI");
  releaseDelete.resolve();
  await expect(modal.getByText("Where to next?")).toBeVisible();
  await p.unroute("**/api/ai/history/*");
  await click("Recent chats", modal);
  await see("No saved chats yet.");
  await click("Back to chat", modal);
  await expect(modal.getByText("Where to next?")).toBeVisible();
  await click("Close assistant");
  await p.reload();
  await click("Plan with AI");
  await expect(modal.getByText("Where to next?")).toBeVisible();
  await expect(modal.getByRole("alert")).toHaveCount(0);
  console.log("PASS deleted chat stays cleared after slow delete, back, reopen and refresh");
  await field("Travel question", "Create Goa trip");
  await click("Send message");
  await see("Coast");
  await field("Travel question", "Rename it Coast escape");
  await click("Send message");
  await see("Coast escape");
  await p.route("**/api/ai/itinerary", route => route.fulfill({
    json: { days: [{ date: draft.start, stops: [
      { title: "Beach walk", location: "Baga", start: "08:00", end: "09:00", estimate: 0 },
      { title: "Lunch", location: "Panaji", start: "12:00", end: "13:00", estimate: 350 },
    ] }] },
  }));
  await click("Generate itinerary");
  await click("Remove Beach walk");
  await expect(modal.getByText("Lunch", {exact: true})).toBeVisible();
  expect(creates).toBe(0);
  await click("Create trip", modal);
  await click("Open trip", modal);
  await see("Coast escape");
  await p.reload();
  await see("Coast escape");
  expect(creates).toBe(1);
  await tab("Itinerary");
  await see("Lunch");
  await expect(p.getByText("Beach walk", {exact:true})).toHaveCount(0);
  console.log("PASS AI draft review, cancellation, edit and confirmed creation");
  await p.unroute("**/api/ai/itinerary");
  let sent;
  const waitPlan = Promise.withResolvers();
  await p.route("**/api/ai/itinerary", async route => {
    sent = route.request().postDataJSON();
    await waitPlan.promise;
    return route.fulfill({ json: { days: sent.dates.map((date, i) => ({ date, stops: [
      { title: i ? "Beach day " + i : "Sunset walk", location: "Baga", start: "17:00", end: "18:00", estimate: 0 },
    ] })) } });
  });
  await click("Plan with AI");
  await checkFloatingChat();
  await click("Plan my free days");
  await expect(modal.getByText(/What would you like to do in Goa/)).toBeVisible();
  expect(sent).toBeUndefined();
  await expect(modal.getByRole("button", {name:/^(Skip|Cancel)$/})).toHaveCount(0);
  await expect(modal.getByRole("button", {name:"Send message"})).toBeDisabled();
  await click("New chat", modal);
  await click("Recent chats", modal);
  await click("Rename Plan my free days", modal);
  await field("Chat title", "Goa ideas");
  await click("Save", modal);
  await click("Goa ideas", modal);
  await expect(modal.getByText(/What would you like to do in Goa/)).toBeVisible();
  await click("New chat", modal);
  await field("Travel question", "is trip me itinerary add kro");
  await click("Send message");
  await expect(modal.getByText(/Goa mein kya karna pasand karoge/)).toBeVisible();
  expect(sent).toBeUndefined();
  await p.unroute("**/api/ai/chat");
  let topic;
  await p.route("**/api/ai/chat", route => {
    topic = route.request().postDataJSON();
    return route.fulfill({ contentType: "application/x-ndjson",
      body: '{"text":"* **Slow meals:** A relaxed pace leaves time for breaks."}\n{"done":true}\n' });
  });
  await click("Relaxed pace", modal);
  await expect(modal.getByText("• Slow meals: A relaxed pace leaves time for breaks.", { exact: true })).toBeVisible();
  expect(topic.message).toContain("Relaxed pace");
  expect(topic.currentTrip.place).toBe("Goa");
  expect(topic.history).toEqual([]);
  expect(sent).toBeUndefined();
  await click("Plan my free days", modal);
  await expect(modal.getByText("Ask about a topic instead")).toBeVisible();
  await expect(modal.getByLabel("Travel question")).toHaveValue("");
  await field("Travel question", "Beaches and cafés");
  await click("Send message");
  await expect(modal.getByText(/Building your itinerary/)).toBeVisible();
  await expect(modal.getByLabel("Travel question")).toBeVisible();
  waitPlan.resolve();
  await see("Sunset walk");
  await expect(modal).toHaveCount(1);
  expect(sent.preferences).toContain("Beaches and cafés");
  expect(sent.trip.place).toBe("Goa");
  expect(sent.trip.budget).toBe("40000.00");
  expect(sent.dates).toEqual(["2031-01-11", "2031-01-12", "2031-01-13", "2031-01-14", "2031-01-15"]);
  await expect(modal.locator("summary").first()).toContainText("Day 2 ·");
  await expect(modal.getByText(/5 of 5 free days/)).toBeVisible();
  await click("Recent chats", modal);
  await expect(modal.getByText("Goa ideas", { exact: true })).toBeVisible();
  await p.reload();
  let historyReads = 0;
  p.on("request", req => {
    if (req.method() === "GET" && new URL(req.url()).pathname.startsWith("/api/ai/history")) historyReads++;
  });
  await click("Plan with AI");
  await see("Sunset walk");
  expect(historyReads).toBe(1);
  await click("Lower costs", modal);
  await expect(modal.getByRole("alert")).toContainText("Add activities or discard the plan");
  await expect(modal.getByLabel("Travel question")).toHaveValue("");
  await field("Travel question", "More beaches");
  await click("Send message");
  await expect(modal.getByLabel("Travel question")).toHaveValue("More beaches");
  await expect(modal.getByText("Sunset walk")).toBeVisible();
  await click("Discard plan", modal);
  await click("Close assistant");
  await click("Plan with AI");
  await expect(modal.getByText(/Plan discarded/)).toBeInViewport();
  await click("New chat", modal);
  await expect(modal.getByRole("button", {name:"Plan my free days"})).toBeVisible();
  await click("Recent chats", modal);
  await click("is trip me itinerary add kro", modal);
  await expect(modal.getByText(/Plan discarded/)).toBeInViewport();
  await expect(modal.getByText("Beaches and cafés")).toBeVisible();
  await click("Plan my free days", modal);
  await expect(modal.getByText("Ask about a topic instead")).toBeVisible();
  await field("Travel question", "Beaches and cafés");
  await click("Send message");
  await see("Sunset walk");
  await click("Add activities", modal);
  await expect(modal.getByText(/Activities added to your itinerary/)).toBeVisible();
  await click("Close assistant");
  await p.reload();
  await see("Lunch");
  await p.getByRole("button", { name: /Day 2\b/ }).first().click();
  await see("Sunset walk");
  await p.getByRole("button", { name: /Day 1\b/ }).first().click();
  expect(creates).toBe(1);
  console.log("PASS AI appends to current trip without recreating it");
  await p.unroute("**/api/ai/chat");
  const activity = { kind: "activity", title: "Baga walk", location: "Baga", date: draft.start,
    start: "07:00", end: "08:00", notes: "", cost: "100" };
  const expense = { kind: "expense", title: "Dinner", amount: "1500.50", date: draft.start,
    category: "Food", payer: "SELF", participants: ["SELF"] };
  let writes = 0;
  p.on("request", req => {
    if (req.method() === "POST" && /\/(activities|expenses)$/.test(new URL(req.url()).pathname)) writes++;
  });
  const actions = {
    "Morning walk": { ...activity, title: "Morning walk" },
    Dinner: expense,
    "Amount 1800": { ...expense, amount: "1800" },
    Packing: { kind: "checklist", title: "Packing list", items: ["Passport", "Charger"] },
    Stay: { kind: "booking", title: "Beach house", ref: "ABC123", type: "Hotel", status: "Confirmed",
      start: draft.start + "T13:00", end: draft.end + "T10:00", notes: "" },
    Vote: { kind: "poll", question: "Where next?", options: ["Beach", "Fort"] },
  };
  await p.route("**/api/ai/chat", route => route.fulfill({
    contentType: "application/x-ndjson",
    body: JSON.stringify({ done: true, action: actions[route.request().postDataJSON().message] ?? activity }) + "\n",
  }));
  await click("Plan with AI");
  await field("Travel question", "Add Baga walk to my itinerary day 1 at 7am");
  await click("Send message");
  await see("Baga walk");
  await click("Discard", modal);
  expect(writes).toBe(0);
  async function ask(text) {
    await field("Travel question", text);
    await click("Send message", modal);
  }
  await ask("Add Baga walk");
  await see("Baga walk");
  await ask("Morning walk");
  await expect(modal.getByRole("heading", { name: "Morning walk" })).toBeVisible();
  await click("Add activity", modal);
  await see("Activity added.");
  await ask("Dinner");
  await expect(modal.getByText(/₹1,500\.50 · Paid by/)).toBeVisible();
  await ask("Amount 1800");
  await expect(modal.getByText(/₹1,800 · Paid by/)).toBeVisible();
  expect(writes).toBe(1);
  await click("Add expense", modal);
  await see("Expense added.");
  await ask("Packing");
  await expect(modal.getByRole("combobox")).toHaveCount(0);
  await click("Assign", modal);
  await modal.getByRole("combobox", { name: "Assign Passport" }).click();
  await p.getByRole("option", { name: "Arjun Mehta" }).click();
  await click("Create checklist", modal);
  await see("Checklist created.");
  await ask("Packing");
  await click("Create unassigned", modal);
  await expect(modal.getByText("Checklist created.", { exact: true })).toHaveCount(2);
  for (const [message, button, saved] of [
    ["Stay", "Add booking", "Booking added."],
    ["Vote", "Create poll", "Poll created."],
  ]) {
    await ask(message);
    await click(button, modal);
    await see(saved);
  }
  const edits = [];
  p.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (req.method() === "PATCH" && /\/(activities|expenses|reservations|items)\//.test(path))
      edits.push(path.split("/").at(-2));
    if (req.method() === "POST" && path.endsWith("/reservations")) edits.push("duplicate");
  });
  for (const [message, result] of [
    ["Hotel booking pending mark karo", "Booking updated."],
    ["Morning walk Baga activity ka time 5 PM kar do", "Activity updated."],
    ["Dinner expense 1800 se 2000 kar do", "Expense updated."],
    ["Passport ko unassigned kar do", "Assignment updated."],
  ]) {
    await ask(message);
    if (message.startsWith("Passport")) {
      await expect(modal.getByText(/More than one record matches/)).toBeVisible();
      await modal.getByRole("button", { name: /Packing list.*Passport.*Arjun Mehta/ }).click();
    }
    await click("Save changes", modal);
    await see(result);
  }
  expect(edits).toEqual(["reservations", "activities", "expenses", "items"]);
  await click("Close assistant");
  await tab("Itinerary");
  await see("Morning walk");
  await tab("Expenses");
  await see("Dinner");
  expect(writes).toBe(2);
  console.log("PASS AI activity and expense review before saving");
  await p.route("**/api/ai/usage", route => route.fulfill({ json: { remaining: 0, limit: 20 } }));
  let blockedRequests = 0;
  await p.route("**/api/ai/chat", route => {
    blockedRequests++;
    return route.fulfill({ status: 429, json: { error: "Please wait a minute before sending more messages." } });
  });
  await click("Plan with AI");
  await expect(modal.getByText(/0 of 20 AI requests left/)).toBeVisible();
  await click("New chat", modal);
  await ask("Recommend restaurants near me");
  await expect(modal.getByRole("alert")).toHaveText("Daily limit reached.");
  await ask("Show my trip summary");
  await expect(modal.getByText(/Activities:/)).toBeVisible();
  expect(blockedRequests).toBe(0);
  console.log("PASS daily quota blocks generation but keeps local lookups available");
} catch (e) {
  console.log(e.message.slice(0, 700));
  console.log((await p.locator("body").innerText()).slice(-700));
  await shot("failed");
  process.exitCode = 1;
} finally {
  await browser.close();
  await harness.stop();
}
