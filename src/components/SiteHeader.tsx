// Top bar on every page: logo, nav, account menu. Server Component.
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import Logo from "./Logo";
import UnreadBadge from "./UnreadBadge";
import UserMenu from "./UserMenu";
import { PlusIcon } from "./Icons";

export default async function SiteHeader({ children }: { children?: React.ReactNode }) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  const { data: profile } = userId
    ? await supabase.from("profiles").select("name, edu_verified").eq("id", userId).single()
    : { data: null };
  const { data: unread } = userId ? await supabase.rpc("unread_conversation_count") : { data: 0 };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3 px-4 sm:gap-x-6 py-3 md:px-8 lg:flex-nowrap">
        <Link href="/" aria-label="ApartmentInsider home" className="order-1 shrink-0">
          {/* Phones: icon only when the row is busy (search pill or logged-in icons). */}
          <Logo compact={Boolean(children) || Boolean(userId)} />
        </Link>
        {/* Search pill: centered on wide screens, its own row on phones/tablets. */}
        {children && <div className="order-3 w-full lg:order-2 lg:max-w-3xl lg:flex-1">{children}</div>}
        <nav className="order-2 flex items-center gap-0.5 text-sm sm:gap-1 font-semibold lg:order-3">
          {userId ? (
            <>
              <Link href="/sublets/new" className="btn btn-ghost btn-sm hidden sm:inline-flex">Post your place</Link>
              <Link href="/sublets/new" className="btn btn-ghost btn-sm sm:hidden" aria-label="Post your place"><PlusIcon className="h-5 w-5" /></Link>
              <UnreadBadge initialCount={typeof unread === "number" ? unread : 0} userId={userId} />
              {/* Never show the email here: it would be visible on every screen share. */}
              <UserMenu name={profile?.name ?? null} verified={Boolean(profile?.edu_verified)} />
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost btn-sm">Log in</Link>
              <Link href="/login?mode=signup" className="btn btn-primary btn-sm">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
