// Server-only transport used by the Vercel webhook and the Render API.
import { z } from "zod";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function template(heading: string, content: string) {
  return `<div style="background:#faf8f3;padding:24px 12px;color:#20211e;font:16px/1.6 Arial,sans-serif">
    <div style="max-width:480px;margin:auto;background:white;border:1px solid #dedbd3;border-radius:18px;padding:28px">
      <b style="font-size:26px">Trip<span style="color:#f47537">Z</span></b>
      <h1 style="font-size:23px;line-height:1.3">${escapeHtml(heading)}</h1>
      ${content}
    </div></div>`;
}

type InlineImage = { filename: string; content_id: string; content: string };

async function send(key: string, to: string, subject: string, text: string, html: string, image?: InlineImage) {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM || !z.email().safeParse(to).success)
    throw new Error("Email configuration or address missing");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    signal: AbortSignal.timeout(7000),
    body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, text, html,
      attachments: image ? [image] : undefined }),
  });
  if (!response.ok) throw new Error("Email provider unavailable");
}

export function sendCode(id: string, to: string, code: string) {
  const note = "Never share this code. If you didn’t request it, you can ignore this email.";
  return send("otp/" + id, to, "Your TripZ verification code",
    `Your TripZ verification code is ${code}. ${note}`,
    template("Your verification code", `<p>Enter this code in TripZ to continue.</p>
      <div style="background:#fff0e6;padding:16px;text-align:center;font-size:30px;font-weight:bold;letter-spacing:6px">${escapeHtml(code)}</div>
      <p style="color:#64655f;font-size:14px">${note}</p>`));
}

export function sendInvitation(invite: {
  id: string; email: string; role: string; expires: Date;
}, trip: { title: string; place: string; start: Date; end: Date }, inviter: string) {
  const origin = new URL(process.env.WEB_ORIGIN || "http://127.0.0.1:3010");
  const local = process.env.NODE_ENV !== "production" &&
    origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname);
  if (origin.protocol !== "https:" && !local)
    throw new Error("Missing public invitation origin");
  const url = new URL("/invite", origin);
  url.searchParams.set("id", invite.id);
  const dates = new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).formatRange(trip.start, trip.end);
  const expiry = invite.expires.toLocaleString("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  }) + " UTC";
  const heading = `${inviter} invited you to ${trip.title}`;
  const note = "Use this email address to sign in or create your TripZ account.";
  const banner = readFileSync(join(process.cwd(), "src/shared/tripz-invite.png"), "base64");
  const html = `<!doctype html>
<html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@media only screen and (max-width:480px){.outer{padding:12px 6px!important}.inner{padding:24px 18px!important}}</style></head>
<body style="margin:0;background:#f6f5f0">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(heading)} · ${escapeHtml(trip.place)} · ${dates}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f6f5f0">
<tr><td class="outer" align="center" style="padding:32px 12px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff"
    style="max-width:540px;table-layout:fixed;color:#202522;font-family:Arial,Helvetica,sans-serif;border:1px solid #e2e1da;border-radius:20px;overflow:hidden">
    <tr><td><img src="cid:tripz-landscape" alt="TripZ" width="540"
      style="width:100%;height:auto;display:block;border-radius:19px 19px 0 0;font-size:21px;font-weight:bold"></td></tr>
    <tr><td class="inner" style="padding:32px 36px;overflow-wrap:anywhere;word-break:break-word">
      <h1 style="margin:0;font-size:23px;line-height:29px;letter-spacing:-1px">You’re invited<span style="color:#eb672f">!</span></h1>
      <p style="margin:8px 0 22px;color:#555d59;font-size:14px;line-height:21px"><strong style="color:#202522">${escapeHtml(inviter)}</strong> invited you to join a trip on TripZ.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#fff8ee"
        style="table-layout:fixed;border:1px solid #efdfca;border-radius:14px">
        <tr><td style="padding:18px 18px 15px">
          <h2 style="margin:0;font-size:18px;letter-spacing:-.5px;line-height:24px">${escapeHtml(trip.title)}</h2>
          <p style="margin:4px 0 0;color:#62594e;font-size:14px;line-height:20px">${escapeHtml(trip.place)}</p>
        </td></tr>
        <tr><td style="border-top:1px dashed #d8c5aa;padding:15px 18px 18px">
          <div style="color:#74634c;font-size:11px;font-weight:bold;letter-spacing:1.4px;line-height:16px">TRAVEL DATES</div>
          <div style="margin:3px 0 14px;font-size:14px;line-height:21px;font-weight:bold">${dates}</div>
          <span style="color:#62594e;font-size:13px">Your role</span>&nbsp;
          <span style="display:inline-block;background:#d9eee5;color:#205044;font-weight:bold;font-size:12px;line-height:20px;padding:2px 11px;border-radius:20px">${escapeHtml(invite.role)}</span>
        </td></tr>
      </table>
      <div style="padding:22px 0 16px">
        <a href="${escapeHtml(url.href)}" style="display:block;text-align:center;background:#ff905c;color:#201f1c;padding:14px 8px;border:2px solid #201f1c;border-radius:12px;box-shadow:3px 3px 0 #201f1c;font-size:14px;font-weight:bold;line-height:21px;text-decoration:none">View invitation</a>
      </div>
      <p style="margin:0;text-align:center;color:#606963;font-size:13px;line-height:21px">${note}</p>
      <p style="margin:20px 0 0;padding-top:16px;border-top:1px solid #eeeae4;text-align:center;font-size:12px;line-height:19px;color:#69706b">Invitation expires ${expiry}</p>
    </td></tr>
  </table>
</td></tr></table></body></html>`;
  return send("invite/" + invite.id, invite.email, "You’re invited to a trip on TripZ",
    `${heading}\n${trip.place} · ${dates}\nYour role: ${invite.role}\n\nView invitation: ${url.href}\n${note}\nInvitation expires ${expiry}`,
    html, { filename: "tripz.png", content_id: "tripz-landscape", content: banner });
}
