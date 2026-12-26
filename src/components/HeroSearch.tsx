"use client";
// The big "Where's your internship?" box on the landing page.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AddressInput, { type Place } from "./AddressInput";
import { SearchIcon } from "./Icons";

// Areas that already have listings saved, so a visitor's first search isn't empty.
const EXAMPLES = [
  { label: "Midtown Manhattan", place: { label: "Midtown Manhattan, New York, NY", lat: 40.7549, lng: -73.984 } },
  { label: "South Lake Union, Seattle", place: { label: "South Lake Union, Seattle, WA", lat: 47.6256, lng: -122.3344 } },
];

function urlFor(p: { label: string; lat: number; lng: number }) {
  const q = new URLSearchParams({ address: p.label, lat: p.lat.toFixed(5), lng: p.lng.toFixed(5), radius: "3" });
  return `/?${q}`;
}

export default function HeroSearch() {
  const router = useRouter();
  const [chosen, setChosen] = useState<Place | null>(null);
  const resolveTyped = useRef<(() => Promise<Place | null>) | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const place = chosen ?? (await resolveTyped.current?.()) ?? null;
    if (!place) return setError("Pick your office address from the list.");
    router.push(urlFor(place));
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <form onSubmit={onSubmit} className="card flex gap-2 rounded-full p-2 shadow-[0_8px_30px_rgba(20,33,61,0.10)]">
        <AddressInput
          placeholder="Your office address"
          types="address,street,neighborhood,place,postcode"
          onChoose={(p) => { setChosen(p); setError(null); }}
          resolverRef={resolveTyped}
          error={error}
          inputClassName="border-transparent bg-transparent px-4 py-3 text-base focus:border-transparent focus:ring-0"
        />
        <button className="btn btn-primary btn-lg shrink-0" aria-label="Search">
          <SearchIcon className="h-5 w-5" />
          <span className="hidden sm:inline">Search</span>
        </button>
      </form>
      <p className="mt-3 text-sm text-muted">
        Try:{" "}
        {EXAMPLES.map((ex, i) => (
          <span key={ex.label}>
            {i > 0 && " · "}
            <button type="button" onClick={() => router.push(urlFor(ex.place))} className="link font-normal">{ex.label}</button>
          </span>
        ))}
      </p>
    </div>
  );
}
