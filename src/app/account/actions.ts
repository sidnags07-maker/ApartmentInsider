"use server";
// Account settings + .edu verification. Public POST endpoints: check everything here.
// Verification writes use the secret-key client because users must never be able
// to set edu_verified themselves (they have no UPDATE grant on that column).
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMail } from "@/lib/mailer";

type Result = { ok: true; message?: string } | { ok: false; error: string };

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_DAY = 5;
const RESEND_AFTER_SECONDS = 60;
// Any school address ending in .edu (subdomains allowed, e.g. cs.iu.edu).
const EDU_EMAIL = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)+edu$/;

async function currentUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

// Keyed hash (HMAC): without the server secret, a leaked hash can't be checked
// against all 1,000,000 possible codes.
function hashCode(userId: string, code: string) {
  return createHmac("sha256", process.env.SUPABASE_SECRET_KEY!).update(`${userId}:${code}`).digest("hex");
}

export async function saveProfile(name: string, hasCar: boolean): Promise<Result> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  const clean = typeof name === "string" ? name.trim() : "";
  if (clean.length < 1 || clean.length > 80) return { ok: false, error: "Name must be 1 to 80 characters." };
  if (typeof hasCar !== "boolean") return { ok: false, error: "Invalid value." };
  // Users can only update name/school/has_car (column grants), and only their own row (RLS).
  const { error } = await supabase.from("profiles").update({ name: clean, has_car: hasCar }).eq("id", userId);
  return error ? { ok: false, error: "Couldn't save." } : { ok: true, message: "Saved." };
}

export async function sendEduCode(rawEmail: string): Promise<Result> {
  const { userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  if (email.length > 254 || !EDU_EMAIL.test(email)) return { ok: false, error: "Enter a school email ending in .edu." };

  const admin = createAdminClient();
  const { data: used } = await admin.from("edu_verified_emails").select("user_id").eq("email", email).maybeSingle();
  if (used && used.user_id !== userId) return { ok: false, error: "That school email already verified another account." };

  // Rate limits: one code per minute, five per day.
  const { data: pending } = await admin.from("edu_verifications").select("*").eq("user_id", userId).maybeSingle();
  const now = new Date();
  let sentToday = 0;
  if (pending) {
    const last = new Date(pending.last_sent_at);
    if (now.getTime() - last.getTime() < RESEND_AFTER_SECONDS * 1000) {
      return { ok: false, error: "Wait a minute before asking for another code." };
    }
    sentToday = last.toDateString() === now.toDateString() ? pending.sent_today : 0;
    if (sentToday >= MAX_SENDS_PER_DAY) return { ok: false, error: "Too many codes today. Try again tomorrow." };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0"); // crypto-random, not Math.random
  const { error } = await admin.from("edu_verifications").upsert({
    user_id: userId,
    email,
    code_hash: hashCode(userId, code),
    expires_at: new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString(),
    attempts: 0,
    sent_today: sentToday + 1,
    last_sent_at: now.toISOString(),
  });
  if (error) {
    console.error("sendEduCode:", error.message);
    return { ok: false, error: "Couldn't create a code. Try again." };
  }

  try {
    await sendMail({
      to: email,
      subject: `Your ApartmentInsider code: ${code}`,
      text: `Your verification code is ${code}. It expires in ${CODE_MINUTES} minutes.\n\nIf you didn't ask for this, ignore this email.`,
    });
  } catch (e) {
    console.error("sendEduCode mail:", e instanceof Error ? e.message : e);
    return { ok: false, error: "Couldn't send the email. Try again later." };
  }
  return { ok: true, message: `We sent a 6-digit code to ${email}.` };
}

export async function verifyEduCode(rawCode: string): Promise<Result> {
  const { userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  const code = typeof rawCode === "string" ? rawCode.replace(/\D/g, "") : "";
  if (code.length !== 6) return { ok: false, error: "Enter the 6-digit code." };

  const admin = createAdminClient();
  const { data: pending } = await admin.from("edu_verifications").select("*").eq("user_id", userId).maybeSingle();
  if (!pending) return { ok: false, error: "Ask for a code first." };
  if (new Date(pending.expires_at) < new Date()) return { ok: false, error: "That code expired. Ask for a new one." };
  if (pending.attempts >= MAX_ATTEMPTS) return { ok: false, error: "Too many wrong tries. Ask for a new code." };

  // Constant-time comparison: doesn't leak how many characters matched through timing.
  const expected = Buffer.from(pending.code_hash, "hex");
  const actual = Buffer.from(hashCode(userId, code), "hex");
  if (!timingSafeEqual(expected, actual)) {
    await admin.from("edu_verifications").update({ attempts: pending.attempts + 1 }).eq("user_id", userId);
    const left = MAX_ATTEMPTS - pending.attempts - 1;
    return { ok: false, error: left > 0 ? `Wrong code. ${left} tries left.` : "Wrong code. Ask for a new one." };
  }

  // Claim the email (unique: fails if another account got there first).
  const { error: claimError } = await admin
    .from("edu_verified_emails")
    .upsert({ email: pending.email, user_id: userId }, { onConflict: "user_id" });
  if (claimError) {
    return { ok: false, error: claimError.code === "23505" ? "That school email already verified another account." : "Couldn't verify. Try again." };
  }

  const domain = pending.email.split("@")[1];
  await admin.from("profiles").update({ edu_verified: true, school_domain: domain, edu_verified_at: new Date().toISOString() }).eq("id", userId);
  await admin.from("edu_verifications").delete().eq("user_id", userId);
  return { ok: true, message: `Verified! You're a verified student at ${domain}.` };
}
