// /messages/<id>: one conversation.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import ChatThread from "@/components/ChatThread";
import VerifiedBadge from "@/components/VerifiedBadge";
import { markRead } from "../actions";
import type { ChatMessage } from "@/lib/messages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HISTORY = 200; // most recent messages to load

type Person = { name: string | null; edu_verified: boolean; school_domain: string | null };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");

  // RLS: if you're not in this conversation, it simply doesn't exist for you.
  const { data: convo } = await supabase
    .from("conversations")
    .select(`id, renter_id, owner_id,
      listing:listings (id, address, price_monthly),
      renter:profiles!conversations_renter_id_fkey (name, edu_verified, school_domain),
      owner:profiles!conversations_owner_id_fkey (name, edu_verified, school_domain)`)
    .eq("id", id)
    .maybeSingle();
  if (!convo) notFound();

  const { data: recent } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, body, sent_at")
    .eq("conversation_id", id)
    .order("sent_at", { ascending: false })
    .limit(HISTORY);
  const messages = ((recent ?? []) as ChatMessage[]).reverse(); // oldest first on screen

  await markRead(id);

  const c = convo as unknown as {
    renter_id: string;
    listing: { id: string; address: string; price_monthly: number } | null;
    renter: Person | null;
    owner: Person | null;
  };
  const iAmRenter = c.renter_id === userId;
  const other = iAmRenter ? c.owner : c.renter;
  const otherName = other?.name ?? "Member";

  return (
    <div className="flex h-screen flex-col">
      <SiteHeader />
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col border-x border-gray-200 dark:border-gray-800">
        <div className="border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <Link href="/messages" className="text-sm text-blue-600 hover:underline">← Inbox</Link>
          <h1 className="flex flex-wrap items-center gap-2 font-semibold">
            {otherName}
            {other?.edu_verified && <VerifiedBadge school={other.school_domain} />}
          </h1>
          {c.listing ? (
            <Link href={`/listings/${c.listing.id}`} className="text-xs text-gray-500 hover:underline">
              ${c.listing.price_monthly.toLocaleString()}/mo · {c.listing.address}
            </Link>
          ) : (
            <p className="text-xs text-gray-500">Listing no longer available</p>
          )}
        </div>
        <ChatThread conversationId={id} currentUserId={userId} otherName={otherName} initialMessages={messages} />
      </div>
    </div>
  );
}
