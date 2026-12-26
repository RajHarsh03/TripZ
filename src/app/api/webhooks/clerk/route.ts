import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { sendCode } from "../../../../shared/mail";

export async function POST(request: NextRequest) {
  if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET)
    return new Response(null, { status: 503 });
  const event = await verifyWebhook(request).catch(() => null);
  if (!event) return new Response(null, { status: 400 });
  if (event.type === "email.created") {
    const mail = event.data;
    const code = mail.data?.otp_code;
    if (mail.delivered_by_clerk === false && !mail.suppression_reason && code != null) {
      if (!mail.to_email_address || !mail.id || !/^\d{6}$/.test(String(code)))
        return new Response(null, { status: 422 });
      try {
        await sendCode(mail.id, mail.to_email_address, String(code));
      } catch {
        // Return a retryable response without logging the OTP or recipient.
        return new Response(null, { status: 503 });
      }
    }
  }
  return new Response(null, { status: 204 });
}
