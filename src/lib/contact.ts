// Turning contact details from OUTSIDE data (RentCast) into links, safely.
//
// A mailto: link is parsed by the user's email app. If an "email address" from the
// data were  agent@x.com?bcc=stranger@evil.com  the app would silently copy a
// stranger on the user's message. So: strict checks, and encode everything else.

// One plain address: no spaces, commas, semicolons, "?" or "&" (they'd start a new
// recipient or new link parameters).
const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

export function safeEmail(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v && v.length <= 254 && EMAIL.test(v) ? v : null;
}

// US numbers only: 10 digits, or 11 starting with 1. Returns E.164 (+15551234567).
export function safePhone(value: string | null | undefined): string | null {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

// A website from outside data -> a safe https link, or null. Accepts bare domains
// ("urenyc.com"), rejects anything that isn't http(s) (javascript:, data:...) or has
// a login part (https://user:pass@...).
export function safeWebsite(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v || v.length > 300) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)) return null;
    url.protocol = "https:"; // never send people to plain http
    return url.toString();
  } catch {
    return null;
  }
}

export function prettyPhone(e164: string) {
  const d = e164.slice(-10);
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

// Email apps expect CRLF line breaks in mailto bodies.
const enc = (s: string) => encodeURIComponent(s.replace(/\r?\n/g, "\r\n"));

// `to` must come from safeEmail(). Subject and body are encoded, so nothing the
// user types can add recipients or break the link.
export function mailtoHref(to: string, subject: string, body: string) {
  return `mailto:${to}?subject=${enc(subject)}&body=${enc(body)}`;
}

// For people who use Gmail in the browser (no desktop email app).
export function gmailHref(to: string, subject: string, body: string) {
  const url = new URL("https://mail.google.com/mail/");
  url.searchParams.set("view", "cm");
  url.searchParams.set("to", to);
  url.searchParams.set("su", subject);
  url.searchParams.set("body", body);
  return url.toString();
}

// Some email apps truncate very long mailto links.
export const MAX_EMAIL_BODY = 1500;
