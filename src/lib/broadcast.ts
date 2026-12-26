// Server only: tell every open map "listings around here changed".
// One small message; each open page decides if it overlaps and re-runs its own search.
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { AREA_REFRESHED, LIVE_CHANNEL, type AreaRefreshedMessage } from "@/lib/live";

export async function broadcastAreaChanged(area: { lat: number; lng: number; radiusM: number }, refreshId = randomUUID()) {
  const admin = createAdminClient();
  const channel = admin.channel(LIVE_CHANNEL);
  const msg: AreaRefreshedMessage = { refreshId, ...area };
  try {
    // httpSend = send over plain HTTPS. The server doesn't need to stay connected.
    const res = await channel.httpSend(AREA_REFRESHED, msg);
    if (!res.success) console.error("Broadcast failed:", res.status, res.error);
  } catch (e) {
    // A failed broadcast shouldn't fail the action that caused it.
    console.error("Broadcast failed:", e instanceof Error ? e.message : e);
  } finally {
    await admin.removeChannel(channel);
  }
  return refreshId;
}
