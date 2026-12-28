"use client";
// "Message the poster": a form that calls the startConversation Server Action.
// Works even before JavaScript loads (progressive enhancement).
import { useActionState } from "react";
import { startConversation } from "@/app/messages/actions";

export default function MessageButton({ listingId }: { listingId: string }) {
  // On success the action redirects to the chat, so we only ever get an error back.
  const [error, action, pending] = useActionState(startConversation.bind(null, listingId), null);
  return (
    <form action={action}>
      <button disabled={pending} className="btn btn-primary w-full">
        Message the poster
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-500">{error}</p>}
    </form>
  );
}
