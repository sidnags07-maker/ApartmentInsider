"use server";
// Messaging Server Actions. Public POST endpoints: each checks login and input itself.
// RLS is the second layer: even a buggy query here can't read or write someone
// else's conversation.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { limitMessage } from "@/lib/limits";
import { MAX_MESSAGE, type ChatMessage } from "@/lib/messages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function currentUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return { supabase, userId: data?.claims?.sub ?? null };
}

// "Message the poster" button. Reuses the existing conversation if there is one
// (one conversation per renter per listing), then opens it.
// Returns an error message to show under the button; on success it redirects.
export async function startConversation(listingId: string): Promise<string | null> {
  const { supabase, userId } = await currentUser();
  if (!userId) redirect("/login");
  if (!UUID.test(listingId)) throw new Error("Invalid listing");

  const { data: listing } = await supabase
    .from("listings")
    .select("id, owner_id, source, status")
    .eq("id", listingId)
    .maybeSingle();
  if (!listing || listing.source !== "user" || !listing.owner_id) throw new Error("You can't message this listing");
  if (listing.owner_id === userId) redirect(`/listings/${listingId}`); // your own listing

  const { data: existing } = await supabase
    .from("conversations")
    .select("id")
    .eq("listing_id", listingId)
    .eq("renter_id", userId)
    .maybeSingle();

  let id = existing?.id as string | undefined;
  if (!id) {
    const { data: created, error } = await supabase
      .from("conversations")
      .insert({ listing_id: listingId, renter_id: userId, owner_id: listing.owner_id })
      .select("id")
      .single();
    const limited = limitMessage(error, "new conversations");
    if (limited) return limited;
    if (error || !created) {
      console.error("startConversation:", error?.message);
      throw new Error("Couldn't start the conversation");
    }
    id = created.id as string;
  }
  redirect(`/messages/${id}`);
}

export async function sendMessage(
  conversationId: string,
  body: string
): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }> {
  const { supabase, userId } = await currentUser();
  if (!userId) return { ok: false, error: "Log in first." };
  if (!UUID.test(conversationId)) return { ok: false, error: "Invalid conversation." };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { ok: false, error: "Message is empty." };
  if (text.length > MAX_MESSAGE) return { ok: false, error: `Messages are limited to ${MAX_MESSAGE} characters.` };

  // RLS checks you're in this conversation and sending as yourself.
  const { data, error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_id: userId, body: text })
    .select("id, conversation_id, sender_id, body, sent_at")
    .single();
  const limited = limitMessage(error, "messages");
  if (limited) return { ok: false, error: limited };
  if (error || !data) {
    console.error("sendMessage:", error?.message);
    return { ok: false, error: "Couldn't send. Try again." };
  }
  await markRead(conversationId); // your own message counts as read
  return { ok: true, message: data as ChatMessage };
}

// "I've read everything up to now" for the current user.
export async function markRead(conversationId: string) {
  const { supabase, userId } = await currentUser();
  if (!userId || !UUID.test(conversationId)) return;
  const { error } = await supabase
    .from("conversation_reads")
    .upsert({ conversation_id: conversationId, user_id: userId, last_read_at: new Date().toISOString() });
  if (error) console.error("markRead:", error.message);
}
