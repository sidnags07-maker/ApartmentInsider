// Home page. Server Component: it checks the login on the server before sending HTML.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  // getClaims() verifies the token's signature, so this can't be faked with an edited cookie.
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email as string | undefined;
  const userId = data?.claims?.sub;

  // Read this user's row from our profiles table (RLS lets logged-in users read profiles).
  const { data: profile } = userId
    ? await supabase.from("profiles").select("name").eq("id", userId).single()
    : { data: null };

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-3xl font-semibold">ApartmentInsider</h1>
      <p className="text-gray-500">Housing near your internship.</p>

      {email ? (
        <>
          <p>
            Logged in as <strong>{email}</strong>
          </p>
          <p className="text-sm text-gray-500">
            {profile
              ? `Profile found: ${profile.name ?? "(no name)"}`
              : "No profile row found"}
          </p>
          <form action="/auth/signout" method="post">
            <button className="rounded-md border border-gray-300 px-4 py-2">
              Log out
            </button>
          </form>
        </>
      ) : (
        <Link
          href="/login"
          className="rounded-md bg-black px-4 py-2 text-white dark:bg-white dark:text-black"
        >
          Log in or sign up
        </Link>
      )}
    </main>
  );
}
