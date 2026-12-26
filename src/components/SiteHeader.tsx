// Top bar on every page: logo, nav, who's logged in. Server Component.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import UnreadBadge from "./UnreadBadge";

export default async function SiteHeader({ children }: { children?: React.ReactNode }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  const { data: profile } = userId
    ? await supabase.from("profiles").select("name").eq("id", userId).single()
    : { data: null };
  const { data: unread } = userId ? await supabase.rpc("unread_conversation_count") : { data: 0 };

  return (
    <header className="space-y-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/" className="text-lg font-semibold">ApartmentInsider</Link>
        <nav className="flex items-center gap-3 text-sm">
          {userId ? (
            <>
              <Link href="/sublets/new" className="rounded-md bg-black px-3 py-1.5 text-white dark:bg-white dark:text-black">
                + Post a sublet
              </Link>
              <UnreadBadge initialCount={typeof unread === "number" ? unread : 0} userId={userId} />
              <Link href="/my-listings" className="hover:underline">My listings</Link>
              <Link href="/account" className="text-gray-500 hover:underline">{profile?.name ?? auth?.claims?.email}</Link>
              <form action="/auth/signout" method="post">
                <button className="rounded-md border border-gray-300 px-3 py-1">Log out</button>
              </form>
            </>
          ) : (
            <Link href="/login" className="rounded-md bg-black px-3 py-1.5 text-white dark:bg-white dark:text-black">
              Log in
            </Link>
          )}
        </nav>
      </div>
      {children}
    </header>
  );
}
