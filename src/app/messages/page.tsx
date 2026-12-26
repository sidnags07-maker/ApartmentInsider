// /messages: your inbox, newest conversation first.
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import { photoUrl } from "@/lib/photos";

type Row = {
  id: string;
  renter_id: string;
  owner_id: string;
  last_message_at: string;
  listing: { id: string; address: string; price_monthly: number; listing_photos: { url: string; position: number }[] } | null;
  renter: { name: string | null } | null;
  owner: { name: string | null } | null;
  messages: { body: string; sender_id: string; sent_at: string }[];
};

export default async function InboxPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");

  // RLS returns only conversations you're in. Two links to profiles, so name each one.
  const { data } = await supabase
    .from("conversations")
    .select(`id, renter_id, owner_id, last_message_at,
      listing:listings (id, address, price_monthly, listing_photos (url, position)),
      renter:profiles!conversations_renter_id_fkey (name),
      owner:profiles!conversations_owner_id_fkey (name),
      messages (body, sender_id, sent_at)`)
    .order("last_message_at", { ascending: false })
    .order("sent_at", { referencedTable: "messages", ascending: false })
    .limit(1, { referencedTable: "messages" }); // just the latest message, for the preview
  const rows = (data ?? []) as unknown as Row[];

  const { data: reads } = await supabase.from("conversation_reads").select("conversation_id, last_read_at");
  const lastRead = new Map((reads ?? []).map((r) => [r.conversation_id, r.last_read_at as string]));

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-2xl p-6">
        <h1 className="mb-4 text-2xl font-semibold">Messages</h1>
        {rows.length === 0 && (
          <p className="text-gray-500">No conversations yet. Open a sublet and click &quot;Message the poster&quot;.</p>
        )}
        <ul className="divide-y divide-gray-200 dark:divide-gray-800">
          {rows.map((c) => {
            const last = c.messages[0];
            const iAmRenter = c.renter_id === userId;
            const other = (iAmRenter ? c.owner?.name : c.renter?.name) ?? "Member";
            const unread = last && last.sender_id !== userId && last.sent_at > (lastRead.get(c.id) ?? "");
            const cover = c.listing?.listing_photos?.sort((a, b) => a.position - b.position)[0];
            return (
              <li key={c.id}>
                <Link href={`/messages/${c.id}`} className="flex gap-3 py-3 hover:bg-gray-50 dark:hover:bg-gray-900">
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded bg-gray-100 dark:bg-gray-900">
                    {cover && <Image src={photoUrl(cover.url)} alt="" fill sizes="56px" className="object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={unread ? "font-semibold" : ""}>
                        {other} <span className="text-xs text-gray-500">{iAmRenter ? "(poster)" : "(interested renter)"}</span>
                      </span>
                      {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Unread" />}
                    </div>
                    <p className="truncate text-xs text-gray-500">
                      {c.listing ? `$${c.listing.price_monthly.toLocaleString()}/mo · ${c.listing.address}` : "Listing no longer available"}
                    </p>
                    <p className={`truncate text-sm ${unread ? "text-black dark:text-white" : "text-gray-500"}`}>
                      {last ? `${last.sender_id === userId ? "You: " : ""}${last.body}` : "No messages yet"}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
