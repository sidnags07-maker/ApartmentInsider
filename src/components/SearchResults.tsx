"use client";
// Results list + map side by side. Owns "which listing is selected" so that
// clicking a card opens its pin, and clicking a pin highlights its card.
import { useEffect, useState } from "react";
import ListingsMap, { type MapListing, type Office } from "./ListingsMap";
import { bedsLabel, MAX_WALK_MINUTES, milesLabel, minutesLabel, MODE_ICON, priceDrop } from "@/lib/format";
import type { Mode } from "@/lib/commute/types";
import type { Area } from "@/lib/live";
import LiveUpdates from "./LiveUpdates";
import Image from "next/image";
import Link from "next/link";
import { photoUrl } from "@/lib/photos";

type Props = {
  listings: MapListing[];
  center: [number, number];
  office: Office | null;
  primaryMode: Mode;
  commuteNote: string | null;
  area: Area;
  needsRefresh: boolean;
  loggedIn: boolean;
};

export default function SearchResults({
  listings, center, office, primaryMode, commuteNote, area, needsRefresh, loggedIn,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Scroll the selected card into view (e.g. after clicking its pin).
  useEffect(() => {
    if (selectedId) {
      document.getElementById(`listing-${selectedId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [selectedId]);

  return (
    <div className="flex h-full flex-col md:flex-row">
      <aside className="h-64 shrink-0 overflow-y-auto border-b border-gray-200 md:h-auto md:w-96 md:border-b-0 md:border-r dark:border-gray-800">
        <p className="sticky top-0 z-10 border-b border-gray-200 bg-white px-4 py-2 text-sm text-gray-500 dark:border-gray-800 dark:bg-black">
          {listings.length === 0
            ? "No listings match. Try a bigger distance or budget."
            : `${listings.length}${listings.length >= 500 ? "+" : ""} listings${commuteNote ? `, ${commuteNote}` : ""}`}
        </p>
        <LiveUpdates area={area} needsRefresh={needsRefresh} loggedIn={loggedIn} />

        <ul>
          {listings.map((l) => {
            const drop = priceDrop(l.price_monthly, l.price_history);
            const hasContact = Boolean(l.contact_phone || l.contact_email);
            return (
              <li key={l.id} id={`listing-${l.id}`} className="relative">
                <button
                  onClick={() => setSelectedId(l.id)}
                  className={`w-full border-b border-gray-100 px-4 py-3 text-left hover:bg-gray-50 dark:border-gray-900 dark:hover:bg-gray-900 ${
                    selectedId === l.id ? "bg-blue-50 dark:bg-blue-950" : ""
                  }`}
                >
                  {l.cover_photo && (
                    <div className="relative mb-2 h-32 w-full overflow-hidden rounded">
                      <Image src={photoUrl(l.cover_photo)} alt="" fill sizes="384px" className="object-cover" />
                    </div>
                  )}
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">
                      ${l.price_monthly.toLocaleString()}/mo
                      {l.source === "user" && (
                        <span className="ml-2 rounded bg-purple-100 px-1.5 py-0.5 text-xs font-medium text-purple-800">Sublet</span>
                      )}
                    </span>
                    {l.distance_m != null && (
                      <span className="text-xs text-blue-600">{milesLabel(l.distance_m)}</span>
                    )}
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-400">
                    {[bedsLabel(l.bedrooms), l.bathrooms != null ? `${l.bathrooms} ba` : null, l.square_feet ? `${l.square_feet} sqft` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  <div className="truncate text-xs text-gray-500">{l.address}</div>
                  {l.source === "user" && (
                    <div className="text-xs text-purple-700 dark:text-purple-300">
                      Available {l.available_from} to {l.available_to}{l.furnished ? " · Furnished" : ""}
                    </div>
                  )}
                  <CommuteLine commute={l.commute} primaryMode={primaryMode} />
                  <div className="mt-1 flex gap-2 text-xs">
                    {l.rating && (
                      <span className="text-amber-600">★ {l.rating.avg.toFixed(1)} ({l.rating.count})</span>
                    )}
                    {drop > 0 && <span className="text-green-600">↓ ${drop.toLocaleString()}</span>}
                    {l.source === "user"
                      ? <span className="text-gray-500">💬 Message in app</span>
                      : hasContact && <span className="text-gray-500">{l.contact_email ? "✉️ Email agent" : "📞 Call agent"}</span>}
                  </div>
                </button>
                {/* Outside the <button>: a link inside a button is invalid HTML. */}
                <Link href={`/listings/${l.id}`}
                  className="absolute bottom-3 right-4 text-xs text-blue-600 hover:underline">Details →</Link>
              </li>
            );
          })}
        </ul>
      </aside>

      <div className="relative min-h-0 flex-1">
        <ListingsMap
          listings={listings}
          center={center}
          office={office}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </div>
    </div>
  );
}

// "🚇 24 min · 🚶 38 min": the main mode first, then walking if it's realistic.
function CommuteLine({ commute, primaryMode }: { commute: MapListing["commute"]; primaryMode: Mode }) {
  if (!commute) return null;
  const main = commute[primaryMode];
  const walk = commute.walk;
  const parts: string[] = [];
  if (main === null) parts.push(`${MODE_ICON[primaryMode]} no route`);
  else if (main) parts.push(`${MODE_ICON[primaryMode]} ${minutesLabel(main.minutes)}`);
  if (walk && walk.minutes <= MAX_WALK_MINUTES) parts.push(`${MODE_ICON.walk} ${minutesLabel(walk.minutes)}`);
  if (parts.length === 0) return null;
  return <div className="mt-1 text-sm font-medium text-gray-800 dark:text-gray-200">{parts.join(" · ")}</div>;
}
