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

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0"); // crypto-random, not Math.random
  // Rate limits: one code per minute, five per day. The database checks the limits and
  // saves the code in ONE step, so requests sent at the same instant can't slip past.
  const { data: allowed, error } = await admin.rpc("claim_edu_send", {
    p_user_id: userId, p_email: email, p_code_hash: hashCode(userId, code),
    p_valid_minutes: CODE_MINUTES, p_wait_seconds: RESEND_AFTER_SECONDS, p_max_per_day: MAX_SENDS_PER_DAY,
  });
  if (error) {
    console.error("sendEduCode:", error.message);
    return { ok: false, error: "Couldn't create a code. Try again." };
  }
  if (!allowed) {
    // Only to pick the right message; the decision was already made above.
    const { data: last } = await admin.from("edu_verifications").select("last_sent_at").eq("user_id", userId).maybeSingle();
    const tooSoon = last && Date.now() - new Date(last.last_sent_at).getTime() < RESEND_AFTER_SECONDS * 1000;
    return { ok: false, error: tooSoon ? "Wait a minute before asking for another code." : "Too many codes today. Try again tomorrow." };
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
  // Use up one try BEFORE checking the code, in one database step. Counting afterwards
  // would let many guesses sent at the same instant all see "0 tries used".
  const { data: claimed, error: attemptError } = await admin
    .rpc("claim_edu_attempt", { p_user_id: userId, p_max_attempts: MAX_ATTEMPTS })
    .maybeSingle();
  if (attemptError) {
    console.error("verifyEduCode:", attemptError.message);
    return { ok: false, error: "Couldn't check the code. Try again." };
  }
  if (!claimed) return { ok: false, error: "That code expired or had too many wrong tries. Ask for a new one." };
  const pending = claimed as { email: string; code_hash: string; attempts: number };

  // Constant-time comparison: doesn't leak how many characters matched through timing.
  const expected = Buffer.from(pending.code_hash, "hex");
  const actual = Buffer.from(hashCode(userId, code), "hex");
  if (!timingSafeEqual(expected, actual)) {
    const left = MAX_ATTEMPTS - pending.attempts; // attempts already includes this one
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
