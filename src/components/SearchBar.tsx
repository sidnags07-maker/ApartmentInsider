"use client";
// Office address (with autocomplete) + filters. Submitting puts the search in the URL,
// e.g. /?lat=40.74&lng=-74.00&address=...&radius=3&maxPrice=4000&minBeds=1
// so searches can be bookmarked, shared, and survive a refresh.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Suggestion = { id: string; label: string; lat: number; lng: number };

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
  };
};

export default function SearchBar({ initial }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState(initial.address);
  const [chosen, setChosen] = useState<Suggestion | null>(
    initial.lat != null && initial.lng != null
      ? { id: "initial", label: initial.address, lat: initial.lat, lng: initial.lng }
      : null
  );
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [radius, setRadius] = useState(String(initial.radius));
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice ? String(initial.maxPrice) : "");
  const [minBeds, setMinBeds] = useState(initial.minBeds != null ? String(initial.minBeds) : "");
  const [hasCar, setHasCar] = useState(initial.hasCar);
  const [sort, setSort] = useState(initial.sort);
  const [error, setError] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  function onAddressChange(value: string) {
    setQuery(value);
    setChosen(null);
    setError(null);
    if (timer.current) clearTimeout(timer.current);

    if (value.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    // Debounce: wait until the user pauses typing for 300 ms before calling the API,
    // instead of one request per keystroke.
    timer.current = setTimeout(() => fetchSuggestions(value), 300);
  }

  async function fetchSuggestions(value: string): Promise<Suggestion[]> {
    inFlight.current?.abort(); // cancel the previous, now-outdated request
    const controller = new AbortController();
    inFlight.current = controller;

    const url = new URL("https://api.mapbox.com/search/geocode/v6/forward");
    url.searchParams.set("q", value);
    url.searchParams.set("autocomplete", "true");
    url.searchParams.set("country", "us");
    url.searchParams.set("types", "address,street,neighborhood,place,postcode");
    url.searchParams.set("limit", "5");
    url.searchParams.set("proximity", "ip"); // prefer results near the user
    url.searchParams.set("access_token", process.env.NEXT_PUBLIC_MAPBOX_TOKEN!);

    try {
      const res = await fetch(url, { signal: controller.signal });
      const data = await res.json();
      const results: Suggestion[] = (data.features ?? []).map(
        (f: { id: string; properties: { full_address?: string; name: string }; geometry: { coordinates: [number, number] } }) => ({
          id: f.id,
          label: f.properties.full_address ?? f.properties.name,
          lng: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
        })
      );
      setSuggestions(results);
      return results;
    } catch {
      return []; // aborted or network error: keep quiet
    }
  }

  function choose(s: Suggestion) {
    setChosen(s);
    setQuery(s.label);
    setSuggestions([]);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    let place = chosen;
    // Typed an address but didn't click a suggestion: use the best match.
    if (!place && query.trim().length >= 3) {
      place = (await fetchSuggestions(query))[0] ?? null;
    }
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
    setSuggestions([]);
    router.push(`/?${params}`);
  }

  const input =
    "rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-start gap-2">
      <div className="relative min-w-64 flex-1">
        <input
          value={query}
          onChange={(e) => onAddressChange(e.target.value)}
          placeholder="Your office address, e.g. 111 8th Ave, New York"
          className={`${input} w-full`}
          autoComplete="off"
        />
        {suggestions.length > 0 && (
          <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-gray-200 bg-white text-sm text-black shadow-lg">
            {suggestions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => choose(s)}
                  className="w-full px-3 py-2 text-left hover:bg-gray-100"
                >
                  {s.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
      </div>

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
