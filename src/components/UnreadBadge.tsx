"use client";
// "Messages (2)" in the header, kept live: when a message arrives in any of your
// conversations (Realtime + RLS deliver only yours), re-count unread conversations.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChatIcon } from "./Icons";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function UnreadBadge({ initialCount, userId }: { initialCount: number; userId: string }) {
  const [count, setCount] = useState(initialCount);
  const router = useRouter();
  const pathname = usePathname();
  const onInbox = useRef(false);
  useEffect(() => {
    onInbox.current = pathname === "/messages";
  });

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const recount = async () => {
      const { data } = await supabase.rpc("unread_conversation_count");
      if (!cancelled && typeof data === "number") setCount(data);
      if (onInbox.current) router.refresh(); // inbox open: re-render its list with the new message
    };

    (async () => {
      await supabase.realtime.setAuth(); // listen as the logged-in user
      if (cancelled) return;
      channel = supabase
        .channel(`inbox:${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
          if ((payload.new as { sender_id: string }).sender_id === userId) return;
          // Wait a moment: if that chat is open, it marks the message read first.
          if (timer) clearTimeout(timer);
          timer = setTimeout(recount, 1500);
        })
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [userId, router]);

  return (
    <Link href="/messages" className="btn btn-ghost btn-sm relative" aria-label={count > 0 ? `Messages, ${count} unread` : "Messages"}>
      <ChatIcon className="h-5 w-5" />
      <span className="hidden sm:inline">Messages</span>
      {count > 0 && (
        <span className="absolute -top-0.5 left-6 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-semibold text-on-brand">{count}</span>
      )}
    </Link>
  );
}
