/*
 * Sending FlightPath's account emails (verification and password reset).
 *
 * Settings (environment variables, never committed):
 *   SMTP_USER       – the FlightPath Gmail address that sends the emails
 *   SMTP_PASSWORD   – that account's 16-character Gmail *app password*
 *   SMTP_HOST/PORT  – optional, default smtp.gmail.com / 465
 *   EMAIL_FROM      – optional "from" address, defaults to SMTP_USER
 *   EMAIL_TRANSPORT – set to "outbox" ONLY for automated tests on this computer:
 *                     emails are saved to the private .outbox folder instead of sent.
 *                     Ignored on Vercel (previews and the live site).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { after } from "next/server.js";
import nodemailer, { type Transporter } from "nodemailer";

export type Email = { to: string; subject: string; text: string; html: string };

// The local "outbox" test mode can never be used on Vercel (previews or the live site).
const onVercel = !!process.env.VERCEL_ENV;

let transporter: Transporter | undefined;
function smtp() {
  transporter ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: Number(process.env.SMTP_PORT || 465) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD?.replace(/\s+/g, "") },
  });
  return transporter;
}

async function deliver(email: Email) {
  if (process.env.EMAIL_TRANSPORT === "outbox" && !onVercel) {
    const dir = path.join(process.cwd(), ".outbox");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${Date.now()}-${email.to.replace(/[^a-z0-9@.+-]/gi, "_")}.json`), JSON.stringify(email, null, 2));
    return;
  }
  if (!process.env.SMTP_USER || !process.env.SMTP_PASSWORD) {
    throw new Error("Email is not configured: SMTP_USER and SMTP_PASSWORD are required.");
  }
  await smtp().sendMail({ from: `"FlightPath" <${process.env.EMAIL_FROM || process.env.SMTP_USER}>`, ...email });
}

/**
 * Sends an email after the response has gone out, so the page answers just as fast
 * whether or not an account exists (this avoids revealing which emails are registered).
 */
export async function sendEmail(email: Email) {
  const task = () => deliver(email).catch((e) => console.error("[email] sending failed:", e instanceof Error ? e.message : e));
  try {
    after(task);
  } catch {
    await task(); // outside a web request (e.g. a script)
  }
}

// ---------- Templates (same colors as the website) ----------

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(heading: string, intro: string, button: string, url: string, outro: string) {
  return `<!doctype html><html><body style="margin:0;background:#E4EFF5;padding:32px 16px;font-family:Georgia,serif;color:#0F2A3F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#F8FBFC;border:1px solid #BFD3DF;border-radius:16px;padding:28px">
<tr><td style="font:800 22px 'Trebuchet MS',Arial,sans-serif;letter-spacing:-.02em;padding-bottom:18px">FlightPath</td></tr>
<tr><td style="font:800 26px 'Trebuchet MS',Arial,sans-serif;letter-spacing:-.02em;padding-bottom:12px">${esc(heading)}</td></tr>
<tr><td style="font-size:16px;line-height:1.6;color:#47606F;padding-bottom:22px">${intro}</td></tr>
<tr><td style="padding-bottom:22px"><a href="${esc(url)}" style="display:inline-block;background:#0F2A3F;color:#E4EFF5;font:700 16px 'Trebuchet MS',Arial,sans-serif;text-decoration:none;padding:13px 22px;border-radius:999px">${esc(button)}</a></td></tr>
<tr><td style="font-size:14px;line-height:1.6;color:#47606F">${outro}<br><br>If the button doesn't work, copy this link into your browser:<br><span style="word-break:break-all;color:#2E6B4A">${esc(url)}</span></td></tr>
</table>
<p style="font-size:13px;color:#47606F;margin-top:16px">FlightPath: frisbee throwing coaching, founded by Gwen Evans.</p>
</td></tr></table></body></html>`;
}

export function verificationEmail(to: string, name: string, url: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: "Confirm your FlightPath email address",
    text: `Hi ${first},\n\nWelcome to FlightPath! Confirm your email address to finish creating your account:\n\n${url}\n\nThis link expires in 1 hour. If you didn't sign up for FlightPath, you can ignore this email.\n\nFlightPath: frisbee throwing coaching, founded by Gwen Evans.`,
    html: layout(
      "Confirm your email",
      `Hi ${esc(first)}, welcome to FlightPath! Confirm your email address to finish creating your account.`,
      "Confirm my email",
      url,
      "This link expires in 1 hour. If you didn't sign up for FlightPath, you can ignore this email.",
    ),
  };
}

export function resetPasswordEmail(to: string, name: string, url: string): Email {
  const first = name.split(" ")[0] || "there";
  return {
    to,
    subject: "Reset your FlightPath password",
    text: `Hi ${first},\n\nWe received a request to reset your FlightPath password. Choose a new one here:\n\n${url}\n\nThis link expires in 1 hour and can only be used once. If you didn't ask for this, you can ignore this email and your password will stay the same.\n\nFlightPath: frisbee throwing coaching, founded by Gwen Evans.`,
    html: layout(
      "Reset your password",
      `Hi ${esc(first)}, we received a request to reset your FlightPath password.`,
      "Choose a new password",
      url,
      "This link expires in 1 hour and can only be used once. If you didn't ask for this, you can ignore this email and your password will stay the same.",
    ),
  };
}
