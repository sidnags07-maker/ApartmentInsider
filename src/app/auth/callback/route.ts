// Google sign-in and email confirmation links land here with a one-time ?code=.
// We trade that code for a real session (login cookies), then go home.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const flowId = url.searchParams.get("sb_flow_id");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined
    );
    if (!error) {
      return NextResponse.redirect(new URL("/", url.origin));
    }
  }

  return NextResponse.redirect(new URL("/auth/error", url.origin));
}
