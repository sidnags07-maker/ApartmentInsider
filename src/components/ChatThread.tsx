"use client";
// One conversation. New messages arrive live through Supabase Realtime
// ("postgres_changes" on the messages table). Realtime applies the messages RLS
// policy to each listener, so only the two participants ever receive them.
import { useEffect, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { markRead, sendMessage } from "@/app/messages/actions";
import { MAX_MESSAGE, type ChatMessage } from "@/lib/messages";

type Props = {
  conversationId: string;
  currentUserId: string;
  otherName: string;
  initialMessages: ChatMessage[];
};

function timeLabel(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function ChatThread({ conversationId, currentUserId, otherName, initialMessages }: Props) {
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [sending, startSending] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);

  // Add a message once, even if it arrives twice (our own send + the live event).
  function addMessage(m: ChatMessage) {
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  }

  // Live: subscribe to new messages in THIS conversation.
  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    (async () => {
      // Make sure Realtime uses the logged-in user's token, so RLS knows who's listening.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`conversation:${conversationId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
          (payload) => {
            const m = payload.new as ChatMessage;
            addMessage(m);
            if (m.sender_id !== currentUserId) markRead(conversationId); // we're looking at it
          }
        )
        .subscribe((status) => setLive(status === "SUBSCRIBED"));
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [conversationId, currentUserId]);

  // Keep the newest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  function onSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setError(null);
    startSending(async () => {
      const r = await sendMessage(conversationId, text);
      if (r.ok) {
        addMessage(r.message);
        setDraft("");
      } else {
        setError(r.error);
      }
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {messages.length === 0 && (
          <p className="text-center text-sm text-gray-500">
            Say hi to {otherName}. Ask about the dates, roommates, and how to see the place.
          </p>
        )}
        {messages.map((m) => {
          const mine = m.sender_id === currentUserId;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm ${
                mine ? "bg-blue-600 text-white" : "bg-gray-100 text-black dark:bg-gray-800 dark:text-white"}`}>
                {/* Plain text: React escapes it, so nobody can inject HTML into your chat. */}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={`mt-0.5 text-[10px] ${mine ? "text-blue-100" : "text-gray-500"}`}>{timeLabel(m.sent_at)}</p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSend} className="flex gap-2 border-t border-gray-200 p-3 dark:border-gray-800">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter makes a new line.
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSend(e);
            }
          }}
          rows={1}
          maxLength={MAX_MESSAGE}
          placeholder={`Message ${otherName}…`}
          className="min-h-10 flex-1 resize-none rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
        />
        <button disabled={sending || !draft.trim()}
          className="rounded-md bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50">
          Send
        </button>
      </form>
      <p className="px-3 pb-2 text-[11px] text-gray-500">
        {error ? <span className="text-red-500">{error}</span> : live ? "● Live" : "Connecting…"}
        {" · "}Never send deposits before seeing the place or confirming the lease.
      </p>
    </div>
  );
}
