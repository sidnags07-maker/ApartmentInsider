// "Message the poster": a plain form that calls the startConversation Server Action.
// Works even before JavaScript loads (progressive enhancement).
import { startConversation } from "@/app/messages/actions";

export default function MessageButton({ listingId }: { listingId: string }) {
  return (
    <form action={startConversation.bind(null, listingId)}>
      <button className="btn btn-primary w-full">
        Message the poster
      </button>
    </form>
  );
}
