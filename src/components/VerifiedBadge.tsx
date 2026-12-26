// "🎓 Verified student" pill. Only shown when the user proved they own a .edu email.
export default function VerifiedBadge({ school }: { school?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200"
      title={school ? `Verified with a ${school} email` : "Verified with a school email"}>
      🎓 Verified student{school ? ` · ${school}` : ""}
    </span>
  );
}
