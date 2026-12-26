"use client";
// The pill search bar in the header: office, internship dates, budget, distance.
// Submitting puts the search in the URL (/?lat=..&lng=..&address=..&radius=3&maxPrice=4000&from=2027-06-01&to=2027-08-20)
// so searches can be bookmarked, shared, and survive a refresh.
// Filters that only narrow what's already loaded (type, bedrooms, commute...) live in the sidebar.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AddressInput, { type Place } from "./AddressInput";
import { SearchIcon } from "./Icons";

export type SearchFields = {
  radius: string;
  maxPrice: string;
  from: string; // internship start, YYYY-MM-DD
  to: string;
  hasCar: boolean;
  subletsOnly: boolean;
};

type Props = {
  initial: SearchFields & { address: string; lat: number | null; lng: number | null };
};

export function searchUrl(place: { label: string; lat: number; lng: number }, f: SearchFields) {
  const params = new URLSearchParams({
    address: place.label,
    lat: place.lat.toFixed(5),
    lng: place.lng.toFixed(5),
    radius: f.radius,
  });
  if (f.maxPrice) params.set("maxPrice", f.maxPrice);
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  params.set("car", f.hasCar ? "1" : "0");
  if (f.subletsOnly) params.set("sublets", "1");
  return `/?${params}`;
}

export default function SearchBar({ initial }: Props) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Place | null>(
    initial.lat != null && initial.lng != null
      ? { id: "initial", label: initial.address, lat: initial.lat, lng: initial.lng, city: null, state: null, zip: null }
      : null
  );
  const resolveTyped = useRef<(() => Promise<Place | null>) | null>(null);
  const [f, setF] = useState<SearchFields>({
    radius: initial.radius, maxPrice: initial.maxPrice, from: initial.from, to: initial.to,
    hasCar: initial.hasCar, subletsOnly: initial.subletsOnly,
  });
  const [error, setError] = useState<string | null>(null);

  // Change a field; if an office is already chosen, search right away.
  function update(change: Partial<SearchFields>, apply = true) {
    const next = { ...f, ...change };
    setF(next);
    if (apply && chosen) router.push(searchUrl(chosen, next));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const place = chosen ?? (await resolveTyped.current?.()) ?? null; // typed but didn't pick: best match
    if (!place) return setError("Pick your office address from the list.");
    router.push(searchUrl(place, f));
  }

  const field = "flex min-w-0 flex-col justify-center rounded-full px-4 py-1.5 hover:bg-surface";
  const small = "w-full bg-transparent text-sm text-muted outline-none";
  const divider = <span className="hidden h-7 w-px shrink-0 bg-border md:block" />;

  return (
    <form onSubmit={onSubmit}
      className="flex w-full flex-wrap items-center gap-y-1 rounded-3xl border border-border bg-card p-1.5 shadow-[0_2px_12px_rgba(20,33,61,0.08)] md:flex-nowrap md:rounded-full">
      <div className={`${field} w-full md:w-auto md:flex-1`}>
        <span className="pl-0.5 text-xs font-bold">Office</span>
        <AddressInput
          initialText={initial.address}
          placeholder="Your office address"
          types="address,street,neighborhood,place,postcode"
          onChoose={(p) => { setChosen(p); setError(null); }}
          resolverRef={resolveTyped}
          error={error}
          inputClassName="border-0 bg-transparent p-0.5 text-sm shadow-none focus:ring-0"
        />
      </div>
      {divider}
      <div className={`${field} shrink-0`}>
        <span className="text-xs font-bold">Internship</span>
        <span className="flex items-center gap-1">
          <input type="date" value={f.from} onChange={(e) => update({ from: e.target.value })} className={`${small} w-[7.6rem] text-[13px]`} aria-label="Internship start" />
          <span className="text-muted">–</span>
          <input type="date" value={f.to} min={f.from || undefined} onChange={(e) => update({ to: e.target.value })} className={`${small} w-[7.6rem] text-[13px]`} aria-label="Internship end" />
        </span>
      </div>
      {divider}
      <label className={`${field} w-24 shrink-0`}>
        <span className="text-xs font-bold">Budget</span>
        <input type="number" min={0} step={100} value={f.maxPrice} placeholder="Any"
          onChange={(e) => update({ maxPrice: e.target.value }, false)}
          onBlur={() => update({})}
          className={small} aria-label="Max monthly rent" />
      </label>
      {divider}
      <label className={`${field} w-24 shrink-0`}>
        <span className="text-xs font-bold">Distance</span>
        <select value={f.radius} onChange={(e) => update({ radius: e.target.value })} className={`${small} -ml-1`} aria-label="Distance">
          {["1", "2", "3", "5", "10"].map((m) => <option key={m} value={m}>{m} mi</option>)}
        </select>
      </label>
      <button className="btn btn-primary ml-auto h-11 w-11 shrink-0 p-0" aria-label="Search">
        <SearchIcon className="h-5 w-5" />
      </button>
    </form>
  );
}
