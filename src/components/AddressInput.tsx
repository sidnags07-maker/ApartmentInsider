"use client";
// Address box with Mapbox autocomplete. Used by the search bar (office) and the
// sublet form (apartment). The parent owns the chosen place; this owns the typing.
import { useEffect, useRef, useState } from "react";

export type Place = {
  id: string;
  label: string;
  lat: number;
  lng: number;
  city: string | null;
  state: string | null; // "NY"
  zip: string | null;
};

type MapboxFeature = {
  id: string;
  geometry: { coordinates: [number, number] };
  properties: {
    full_address?: string;
    name: string;
    context?: {
      place?: { name: string };
      region?: { region_code?: string };
      postcode?: { name: string };
    };
  };
};

export async function geocode(query: string, types: string, signal?: AbortSignal): Promise<Place[]> {
  const url = new URL("https://api.mapbox.com/search/geocode/v6/forward");
  url.searchParams.set("q", query);
  url.searchParams.set("autocomplete", "true");
  url.searchParams.set("country", "us");
  url.searchParams.set("types", types);
  url.searchParams.set("limit", "5");
  url.searchParams.set("proximity", "ip"); // prefer results near the user
  url.searchParams.set("access_token", process.env.NEXT_PUBLIC_MAPBOX_TOKEN!);
  const res = await fetch(url, { signal });
  const data = await res.json();
  return (data.features ?? []).map((f: MapboxFeature) => ({
    id: f.id,
    label: f.properties.full_address ?? f.properties.name,
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    city: f.properties.context?.place?.name ?? null,
    state: f.properties.context?.region?.region_code ?? null,
    zip: f.properties.context?.postcode?.name ?? null,
  }));
}

type Props = {
  initialText?: string;
  placeholder: string;
  types?: string; // Mapbox feature types to suggest
  onChoose: (place: Place | null) => void; // null = user edited the text, nothing chosen
  // Lets the parent ask "best match for what's typed" on submit.
  resolverRef?: React.RefObject<(() => Promise<Place | null>) | null>;
  error?: string | null;
};

export default function AddressInput({
  initialText = "", placeholder, types = "address", onChoose, resolverRef, error,
}: Props) {
  const [query, setQuery] = useState(initialText);
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  async function fetchSuggestions(value: string): Promise<Place[]> {
    inFlight.current?.abort(); // cancel the previous, now-outdated request
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      const results = await geocode(value, types, controller.signal);
      setSuggestions(results);
      return results;
    } catch {
      return []; // aborted or network error: keep quiet
    }
  }

  // Give the parent a "best match for the current text" function (refs are set in
  // effects, never during render).
  useEffect(() => {
    if (!resolverRef) return;
    resolverRef.current = async () =>
      query.trim().length >= 3 ? ((await fetchSuggestions(query))[0] ?? null) : null;
  });

  function onChange(value: string) {
    setQuery(value);
    onChoose(null);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    // Debounce: wait until the user pauses typing for 300 ms before calling the API.
    timer.current = setTimeout(() => fetchSuggestions(value), 300);
  }

  function choose(p: Place) {
    setQuery(p.label);
    setSuggestions([]);
    onChoose(p);
  }

  return (
    <div className="relative min-w-64 flex-1">
      <input
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700"
        autoComplete="off"
      />
      {suggestions.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-gray-200 bg-white text-sm text-black shadow-lg">
          {suggestions.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => choose(s)} className="w-full px-3 py-2 text-left hover:bg-gray-100">
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}
