// "Verified student" label. Only shown when the user proved they own a .edu email.
import { CheckIcon } from "./Icons";

export default function VerifiedBadge({ school }: { school?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink"
      title={school ? `Verified with a ${school} email` : "Verified with a school email"}>
      <CheckIcon className="h-3.5 w-3.5" />
      Verified student{school ? ` · ${school}` : ""}
    </span>
  );
}
