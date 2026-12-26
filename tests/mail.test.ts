import { createHmac, randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../src/app/api/webhooks/clerk/route";
import { sendInvitation } from "../src/shared/mail";

const key = randomBytes(32);
const send = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
  async () => new Response("{}"),
);
beforeEach(() => {
  vi.stubEnv("CLERK_WEBHOOK_SIGNING_SECRET", "whsec_" + key.toString("base64"));
  vi.stubEnv("RESEND_API_KEY", randomBytes(12).toString("hex"));
  vi.stubEnv("EMAIL_FROM", "TripZ <sender@example.com>");
  vi.stubEnv("WEB_ORIGIN", "https://trip.example.com");
  vi.stubGlobal("fetch", send);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  send.mockClear();
});

function event(delivered: boolean, tamper = false) {
  const body = JSON.stringify({
    type: "email.created", object: "event",
    data: { id: "em_test", object: "email", delivered_by_clerk: delivered,
      to_email_address: "user@example.com", data: { otp_code: "012345" } },
  });
  const time = Math.floor(Date.now() / 1000).toString();
  const sig = createHmac("sha256", key).update("msg_test." + time + "." + body).digest("base64");
  return new NextRequest("https://trip.example.com/api/webhooks/clerk", {
    method: "POST", body: tamper ? body + " " : body,
    headers: { "svix-id": "msg_test", "svix-timestamp": time, "svix-signature": "v1," + sig },
  });
}

test("rejects tampered messages and skips Clerk-delivered emails", async () => {
  expect((await POST(event(false, true))).status).toBe(400);
  expect((await POST(event(true))).status).toBe(204);
  expect(send).not.toHaveBeenCalled();
});
test("retries provider failures with the same key and preserves leading zeroes", async () => {
  send.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await POST(event(false))).status).toBe(503);
  expect((await POST(event(false))).status).toBe(204);
  expect(send).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(send.mock.calls[0][1].body))).not.toHaveProperty("attachments");
  for (const n of [1, 2]) expect(send).toHaveBeenNthCalledWith(n,
    "https://api.resend.com/emails", expect.objectContaining({
      headers: expect.objectContaining({ "Idempotency-Key": "otp/em_test" }),
      body: expect.stringContaining("012345"),
    }));
});
test.each(["http://127.0.0.1:3010", "http://localhost:3010", "https://trip.example.com"])(
  "invites link to %s and escape untrusted values", async (origin) => {
  vi.stubEnv("WEB_ORIGIN", origin);
  const date = new Date("2027-01-01");
  await sendInvitation({ id: "123", email: "user@example.com", role: "Viewer", expires: date },
    { title: "<img>", place: "Goa", start: date, end: date }, "A & B");
  const { html, attachments } = JSON.parse(String(send.mock.calls[0][1].body));
  expect(attachments).toHaveLength(1);
  expect(html).toContain('src="cid:' + attachments[0].content_id + '"');
  expect(attachments[0].content).toMatch(/^iVBOR/);
  expect(html).toContain("A &amp; B");
  expect(html).toContain("Viewer");
  expect(send).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    body: expect.stringContaining(origin + "/invite?id=123"),
  }));
  expect(send).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    body: expect.stringContaining("&lt;img&gt;"),
  }));
});
test.each([["production", "http://localhost:3010"], ["development", "http://localhost.example.com"]])(
  "rejects unsafe invitation origins in %s", (mode, origin) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("WEB_ORIGIN", origin);
    const date = new Date("2027-01-01");
    expect(() => sendInvitation({ id: "123", email: "user@example.com", role: "Viewer", expires: date },
      { title: "Trip", place: "Goa", start: date, end: date }, "A")).toThrow("invitation origin");
    expect(send).not.toHaveBeenCalled();
  },
);
