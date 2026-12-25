// Supabase client using the SECRET key: skips Row Level Security.
// SERVER ONLY (sync jobs, cron). Never import this in a "use client" file.
// Even if someone did, SUPABASE_SECRET_KEY has no NEXT_PUBLIC_ prefix,
// so Next.js would never send it to the browser.
import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
