"use client";
// Keeps the results live:
// 1. If our copy of this area is old, ask the server to refresh it (stale-while-revalidate:
//    the saved listings are already on screen while this runs).
// 2. Listen for "area refreshed" messages (Supabase Realtime broadcast). If a refresh
//    touched our search circle, re-run the search so rented listings vanish and new ones appear.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AREA_REFRESHED, LIVE_CHANNEL, circlesOverlap, type Area, type AreaRefreshedMessage } from "@/lib/live";

type Outcome =
  | { status: "fresh" | "busy" | "limit" | "error" | "live" }
  | { status: "refreshed"; added: number; removed: number; expired: number; refreshId?: string };

type Props = {
  area: Area;
  needsRefresh: boolean; // the server checked: our copy is old (or someone is refreshing it)
  loggedIn: boolean;
};

export default function LiveUpdates({ area, needsRefresh, loggedIn }: Props) {
  const router = useRouter();
  const areaKey = `${area.lat},${area.lng},${area.radiusM}`;
  const [result, setResult] = useState<{ key: string; outcome: Outcome } | null>(null);
  const ownRefreshIds = useRef(new Set<string>());
  const requested = useRef<string | null>(null);
  const areaRef = useRef(area);
  useEffect(() => {
    areaRef.current = area;
  });

  // 1. Refresh our area if it's old.
  useEffect(() => {
    if (!needsRefresh || !loggedIn || requested.current === areaKey) return;
    requested.current = areaKey; // React runs effects twice in dev: only send once

    (async () => {
      let outcome: Outcome;
      try {
        const res = await fetch("/api/refresh-area", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(areaRef.current),
        });
        outcome = res.ok ? await res.json() : { status: "error" };
      } catch {
        outcome = { status: "error" };
      }
      if (outcome.status === "refreshed" && outcome.refreshId) {
        ownRefreshIds.current.add(outcome.refreshId); // we'll get our own broadcast too: skip it
        router.refresh(); // re-run the server search with the fresh data
      }
      setResult({ key: areaKey, outcome });
    })();
  }, [needsRefresh, loggedIn, areaKey, router]);

  // 2. Listen for refreshes from anyone.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(LIVE_CHANNEL)
      .on("broadcast", { event: AREA_REFRESHED }, ({ payload }) => {
        const msg = payload as AreaRefreshedMessage;
        if (ownRefreshIds.current.has(msg.refreshId)) return;
        if (circlesOverlap(areaRef.current, msg)) {
          router.refresh();
          setResult({ key: `${areaRef.current.lat},${areaRef.current.lng},${areaRef.current.radiusM}`, outcome: { status: "live" } });
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel); // close the connection when leaving the page
    };
  }, [router]);

  const outcome = result?.key === areaKey ? result.outcome : null;
  const text = message(outcome, needsRefresh, loggedIn);
  if (!text) return null;
  return <p className="px-4 py-1.5 text-xs text-gray-500">{text}</p>;
}

function message(outcome: Outcome | null, needsRefresh: boolean, loggedIn: boolean): string | null {
  if (!outcome) {
    if (!needsRefresh) return null;
    return loggedIn ? "⟳ Checking for new and rented listings…" : "Log in to load the latest listings for this area.";
  }
  switch (outcome.status) {
    case "refreshed": {
      const parts = [];
      if (outcome.added) parts.push(`${outcome.added} new`);
      if (outcome.removed + outcome.expired) parts.push(`${outcome.removed + outcome.expired} no longer available`);
      return `✓ Updated just now${parts.length ? `: ${parts.join(", ")}` : ", no changes"}`;
    }
    case "live":
      return "✓ Listings updated live";
    case "busy":
      return "⟳ Someone else is refreshing this area. It will update here automatically.";
    case "limit":
      return "Showing saved listings (monthly update limit reached).";
    case "error":
      return "Couldn't check for updates. Showing saved listings.";
    case "fresh":
      return null;
  }
}
