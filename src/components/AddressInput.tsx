"use client";
// Address box with Mapbox autocomplete. Used by the search bar (office) and the
// sublet form (apartment). The parent owns the chosen place; this owns the typing.
//
// Two modes:
// - default: Geocoding API, addresses/areas only (sublet form needs a real address)
// - smart:   Search Box API, also finds companies and places ("Google Kirkland",
//            "Goldman Sachs New York"). Billed per *session* (typing + one pick),
//            so a session token ties the requests together.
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
  // Don't fail silently: a bad request (e.g. an unsupported type) would otherwise
  // look like "no matches" and leave the user stuck.
  if (!res.ok) throw new Error(`Address lookup failed: ${data.message ?? res.status}`);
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

// ---- Smart search (Mapbox Search Box API) ----
type Suggestion = { id: string; title: string; subtitle: string; place?: Place };
type SbSuggestion = { mapbox_id: string; name: string; feature_type: string; full_address?: string; place_formatted?: string };
const SEARCHBOX = "https://api.mapbox.com/search/searchbox/v1";
const token = () => process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;

// `correctedTo` is set when the typo backup changed the query (shown to the user).
type SmartResult = { suggestions: Suggestion[]; correctedTo?: string };

async function smartSuggest(q: string, session: string, signal?: AbortSignal): Promise<SmartResult> {
  const first = officeLike(await suggestRaw(q, session, "poi,address,street,neighborhood,place,postcode", "ip", signal));
  if (first.some((s) => s.feature_type === "poi") || q.trim().split(/\s+/).length < 2) return { suggestions: first.slice(0, 6).map(toSuggestion) };

  // Typo backup: "salesforce indanapolis" finds no company because the city is
  // misspelled. Treat the last 1-2 words as the city, let the Geocoding API fix its
  // spelling, then search the company name near that city.
  const words = q.trim().split(/\s+/);
  for (const n of [1, 2]) {
    if (words.length <= n) break;
    const company = words.slice(0, -n).join(" ");
    const [city] = await geocode(words.slice(-n).join(" "), "place,locality", signal);
    if (!city) continue;
    const near = officeLike(await suggestRaw(company, session, "poi", `${city.lng},${city.lat}`, signal))
      // keep only results actually in that city ("Indianapolis, Indiana, ..." -> "Indianapolis")
      .filter((s) => (s.full_address ?? s.place_formatted ?? "").includes(city.city ?? city.label.split(",")[0]));
    const cityName = city.city ?? city.label.split(",")[0];
    if (near.length) return {
      suggestions: [...near, ...first].slice(0, 6).map(toSuggestion),
      // Only mention it if the spelling actually changed ("indanapolis" -> "Indianapolis").
      correctedTo: words.slice(-n).join(" ").toLowerCase() === cityName.toLowerCase() ? undefined : `${company} ${cityName}`,
    };
  }
  return { suggestions: first.slice(0, 6).map(toSuggestion) };
}

// Places nobody works at: "Amazon Locker", "Salesforce Tower Parking Garage"...
const NOT_AN_OFFICE = /\b(locker|parking|garage|atm|charging|charger|drop ?box|pickup|return|hub counter)\b/i;
const officeLike = (list: SbSuggestion[]) => list.filter((s) => s.feature_type !== "poi" || !NOT_AN_OFFICE.test(s.name));

const toSuggestion = (s: SbSuggestion): Suggestion => ({
  id: s.mapbox_id,
  title: s.name,
  subtitle: s.full_address ?? s.place_formatted ?? "",
});

async function suggestRaw(q: string, session: string, types: string, proximity: string, signal?: AbortSignal): Promise<SbSuggestion[]> {
  const url = new URL(`${SEARCHBOX}/suggest`);
  url.searchParams.set("q", q);
  url.searchParams.set("country", "us");
  url.searchParams.set("types", types);
  url.searchParams.set("limit", "10"); // extra, since non-offices get filtered out
  url.searchParams.set("proximity", proximity);
  url.searchParams.set("session_token", session);
  url.searchParams.set("access_token", token());
  const res = await fetch(url, { signal });
  const data = await res.json();
  if (!res.ok) throw new Error(`Place search failed: ${data.message ?? res.status}`);
  return data.suggestions ?? [];
}

// The chosen suggestion's coordinates come from a second call (ends the session).
async function smartRetrieve(s: Suggestion, session: string): Promise<Place | null> {
  const url = new URL(`${SEARCHBOX}/retrieve/${encodeURIComponent(s.id)}`);
  url.searchParams.set("session_token", session);
  url.searchParams.set("access_token", token());
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(`Place lookup failed: ${data.message ?? res.status}`);
  const f = data.features?.[0];
  if (!f) return null;
  const ctx = f.properties.context ?? {};
  const isAddressOnly = s.subtitle === "" || s.title === s.subtitle || s.subtitle.startsWith(s.title);
  return {
    id: s.id,
    // "Goldman Sachs Headquarters, 200 West St, New York, ..." (company + where it is)
    label: isAddressOnly ? (s.subtitle || s.title) : `${s.title}, ${s.subtitle}`,
    lng: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    city: ctx.place?.name ?? null,
    state: ctx.region?.region_code ?? null,
    zip: ctx.postcode?.name ?? null,
  };
}

type Props = {
  initialText?: string;
  placeholder: string;
  types?: string; // Mapbox feature types to suggest
  onChoose: (place: Place | null) => void; // null = user edited the text, nothing chosen
  // Lets the parent ask "best match for what's typed" on submit.
  resolverRef?: React.RefObject<(() => Promise<Place | null>) | null>;
  error?: string | null;
  inputClassName?: string; // e.g. a bigger box on the landing page
  smart?: boolean; // also find companies/places by name (Search Box API)
};

export default function AddressInput({
  initialText = "", placeholder, types = "address", onChoose, resolverRef, error, inputClassName = "", smart = false,
}: Props) {
  const [query, setQuery] = useState(initialText);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const session = useRef<string>("");
  const [correctedTo, setCorrectedTo] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  async function fetchSuggestions(value: string): Promise<Suggestion[]> {
    inFlight.current?.abort(); // cancel the previous, now-outdated request
    const controller = new AbortController();
    inFlight.current = controller;
    try {
      let results: Suggestion[];
      if (smart) {
        session.current ||= crypto.randomUUID();
        const r = await smartSuggest(value, session.current, controller.signal);
        results = r.suggestions;
        setCorrectedTo(r.correctedTo ?? null);
      } else {
        results = (await geocode(value, types, controller.signal))
          .map((p) => ({ id: p.id, title: p.label, subtitle: "", place: p }));
      }
      setSuggestions(results);
      setLookupError(null);
      return results;
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        console.error(err); // shows the real reason in the browser console
        setLookupError("Address search isn't working right now. Try again in a moment.");
      }
      return [];
    }
  }

  // Give the parent a "best match for the current text" function (refs are set in
  // effects, never during render).
  useEffect(() => {
    if (!resolverRef) return;
    resolverRef.current = async () => {
      if (query.trim().length < 3) return null;
      const first = (await fetchSuggestions(query))[0];
      return first ? toPlace(first) : null;
    };
  });

  // Suggestion -> Place (smart mode needs one more call for the coordinates).
  async function toPlace(s: Suggestion): Promise<Place | null> {
    if (s.place) return s.place;
    try {
      return await smartRetrieve(s, session.current);
    } catch (err) {
      console.error(err);
      setLookupError("Couldn't look up that place. Try another one.");
      return null;
    } finally {
      session.current = ""; // a pick ends the billing session
    }
  }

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

  async function choose(s: Suggestion) {
    setSuggestions([]);
    const p = await toPlace(s);
    if (!p) return;
    setQuery(p.label);
    onChoose(p);
  }

  return (
    <div className="relative min-w-0 flex-1">
      <input
        value={query}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`input ${inputClassName}`}
        autoComplete="off"
        aria-label={placeholder}
      />
      {suggestions.length > 0 && (
        <div className="card absolute z-50 mt-2 w-full min-w-72 sm:min-w-96 overflow-hidden text-left text-sm text-foreground shadow-lg">
          {correctedTo && (
            <p className="border-b border-border bg-surface px-3 py-2 text-xs text-muted">
              Showing results for <span className="font-semibold text-foreground">{correctedTo}</span>
            </p>
          )}
          <ul>
          {suggestions.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => choose(s)} className="w-full px-3 py-2.5 text-left hover:bg-surface">
                <span className="block truncate font-medium">{s.title}</span>
                {s.subtitle && <span className="block truncate text-xs text-muted">{s.subtitle}</span>}
              </button>
            </li>
          ))}
        </ul>
        </div>
      )}
      {(lookupError ?? error) && <p className="mt-1 text-xs text-red-500">{lookupError ?? error}</p>}
    </div>
  );
}
