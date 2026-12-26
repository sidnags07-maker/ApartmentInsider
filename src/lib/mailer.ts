// Sends app emails. SERVER ONLY.
//
// Real sending needs a domain you own + an email service (planned: Resend).
// Until then, in development the "email" is written to .data/dev-mail.log
// (git-ignored) and printed in the terminal, so you can copy the code from there.
// Set RESEND_API_KEY and MAIL_FROM (e.g. "ApartmentInsider <no-reply@yourdomain.com>")
// to send for real.
import { appendFileSync, mkdirSync } from "node:fs";

type Mail = { to: string; subject: string; text: string };

export async function sendMail(mail: Mail) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;

  if (key && from) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: mail.to, subject: mail.subject, text: mail.text }),
    });
    if (!res.ok) throw new Error(`Email send failed: ${res.status}`);
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("Email isn't configured (RESEND_API_KEY / MAIL_FROM)");
  }

  // Development only.
  const entry = `\n=== ${new Date().toISOString()} ===\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`;
  mkdirSync(".data", { recursive: true });
  appendFileSync(".data/dev-mail.log", entry);
  console.log(`[dev mailer] Email to ${mail.to} written to .data/dev-mail.log`);
}
