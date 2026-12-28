// The database refuses inserts over the daily limits (migration 014). This turns
// those refusals into messages people can act on. Returns null for any other error.
export function limitMessage(error: { message: string } | null, what: string): string | null {
  if (error?.message === "daily_limit") return `You've reached today's limit for ${what}. Try again tomorrow.`;
  if (error?.message === "hidden_listing") {
    return "One of your listings was hidden after several reports. You can post again once it's been reviewed.";
  }
  return null;
}
