"use client";
// Office address (with autocomplete) + filters. Submitting puts the search in the URL,
// e.g. /?lat=40.74&lng=-74.00&address=...&radius=3&maxPrice=4000&minBeds=1
// so searches can be bookmarked, shared, and survive a refresh.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AddressInput, { type Place } from "./AddressInput";

type Props = {
  initial: {
    address: string;
    lat: number | null;
    lng: number | null;
    radius: number;
    maxPrice: number | null;
    minBeds: number | null;
    hasCar: boolean;
    sort: "commute" | "distance";
    subletsOnly: boolean;
  };
};

export default function SearchBar({ initial }: Props) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Place | null>(
    initial.lat != null && initial.lng != null
      ? { id: "initial", label: initial.address, lat: initial.lat, lng: initial.lng, city: null, state: null, zip: null }
      : null
  );
  const resolveTyped = useRef<(() => Promise<Place | null>) | null>(null);
  const [radius, setRadius] = useState(String(initial.radius));
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice ? String(initial.maxPrice) : "");
  const [minBeds, setMinBeds] = useState(initial.minBeds != null ? String(initial.minBeds) : "");
  const [hasCar, setHasCar] = useState(initial.hasCar);
  const [sort, setSort] = useState(initial.sort);
  const [subletsOnly, setSubletsOnly] = useState(initial.subletsOnly);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Typed an address but didn't click a suggestion: use the best match.
    const place = chosen ?? (await resolveTyped.current?.()) ?? null;
    if (!place) {
      setError("Pick your office address from the list.");
      return;
    }

    const params = new URLSearchParams({
      address: place.label,
      lat: place.lat.toFixed(5),
      lng: place.lng.toFixed(5),
      radius,
    });
    if (maxPrice) params.set("maxPrice", maxPrice);
    if (minBeds) params.set("minBeds", minBeds);
    params.set("car", hasCar ? "1" : "0");
    if (sort === "distance") params.set("sort", "distance");
    if (subletsOnly) params.set("sublets", "1");
    router.push(`/?${params}`);
  }

  const input =
    "rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-start gap-2">
      <AddressInput
        initialText={initial.address}
        placeholder="Your office address, e.g. 111 8th Ave, New York"
        types="address,street,neighborhood,place,postcode"
        onChoose={(p) => {
          setChosen(p);
          setError(null);
        }}
        resolverRef={resolveTyped}
        error={error}
      />

      <select value={radius} onChange={(e) => setRadius(e.target.value)} className={input} aria-label="Distance">
        {["1", "2", "3", "5", "10"].map((m) => (
          <option key={m} value={m}>Within {m} mi</option>
        ))}
      </select>

      <input
        type="number"
        min={0}
        step={100}
        value={maxPrice}
        onChange={(e) => setMaxPrice(e.target.value)}
        placeholder="Max $/month"
        className={`${input} w-32`}
        aria-label="Max monthly rent"
      />

      <select value={minBeds} onChange={(e) => setMinBeds(e.target.value)} className={input} aria-label="Bedrooms">
        <option value="">Any beds</option>
        <option value="0">Studio+</option>
        <option value="1">1+ bd</option>
        <option value="2">2+ bd</option>
        <option value="3">3+ bd</option>
      </select>

      <label className={`${input} flex cursor-pointer items-center gap-2`}>
        <input type="checkbox" checked={hasCar} onChange={(e) => setHasCar(e.target.checked)} />
        🚗 I have a car
      </label>

      <label className={`${input} flex cursor-pointer items-center gap-2`}>
        <input type="checkbox" checked={subletsOnly} onChange={(e) => setSubletsOnly(e.target.checked)} />
        Sublets only
      </label>

      <select value={sort} onChange={(e) => setSort(e.target.value as "commute" | "distance")} className={input} aria-label="Sort">
        <option value="commute">Fastest commute</option>
        <option value="distance">Closest</option>
      </select>

      <button className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-black">
        Search
      </button>
    </form>
  );
}
