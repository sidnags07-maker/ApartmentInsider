"use client";
// Results: filter sidebar + list + map.
// Desktop (xl): filters | list | map. Tablet: list | map, filters in a drawer.
// Phone: list or map (floating toggle), filters in a drawer. The map stays mounted
// under the list on phones so Mapbox always has a real size.
//
// The sidebar filters narrow what's ALREADY loaded, instantly and without new API calls,
// so their counts are exact. Searches that need the server (office, budget, distance,
// drive vs transit) go through the URL.
import { Star } from "./Stars";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import ListingsMap, { type MapListing, type Office } from "./ListingsMap";
import LiveUpdates from "./LiveUpdates";
import { MAX_WALK_MINUTES, minutesLabel, priceDrop } from "@/lib/format";
import { internshipFit } from "@/lib/fit";
import type { Mode } from "@/lib/commute/types";
import type { Area } from "@/lib/live";
import { photoUrl } from "@/lib/photos";
import { satelliteUrl } from "@/lib/staticMap";
import { CarIcon, CloseIcon, ListIcon, MapIcon, SlidersIcon, TrainIcon, WalkIcon } from "./Icons";

type Props = {
  listings: MapListing[];
  center: [number, number];
  office: Office | null;
  primaryMode: Mode;
  commuteChecked: number; // how many closest listings got commute times
  area: Area;
  needsRefresh: boolean;
  loggedIn: boolean;
  internship: { from: string | null; to: string | null };
  initialSort: Sort;
};

type Sort = "commute" | "distance" | "price" | "rating";
type Filters = {
  maxCommute: number; // 0 = any
  sublet: boolean; agent: boolean; // type (either)
  furnished: boolean;
  minBeds: number; // -1 = any
  msg: boolean; email: boolean; phone: boolean; // contact (any)
};
const NO_FILTERS: Filters = { maxCommute: 0, sublet: false, agent: false, furnished: false, minBeds: -1, msg: false, email: false, phone: false };

type Group = "commute" | "type" | "furnished" | "beds" | "contact";
const isSublet = (l: MapListing) => l.source === "user";

// One test per filter group. Inside a group, options are "either" (OR); across groups, AND.
function passes(l: MapListing, f: Filters, mode: Mode, skip?: Group) {
  const minutes = l.commute?.[mode]?.minutes;
  const tests: Record<Group, boolean> = {
    commute: f.maxCommute === 0 || (minutes != null && minutes <= f.maxCommute),
    type: !(f.sublet || f.agent) || (f.sublet && isSublet(l)) || (f.agent && !isSublet(l)),
    furnished: !f.furnished || l.furnished === true,
    beds: f.minBeds < 0 || (l.bedrooms ?? -1) >= f.minBeds,
    contact: !(f.msg || f.email || f.phone) || (f.msg && isSublet(l)) || (f.email && Boolean(l.contact_email)) || (f.phone && Boolean(l.contact_phone)),
  };
  return (Object.keys(tests) as Group[]).every((g) => g === skip || tests[g]);
}


export default function SearchResults({
  listings, center, office, primaryMode, commuteChecked, area, needsRefresh, loggedIn, internship, initialSort,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [drawer, setDrawer] = useState(false);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>(initialSort);

  // Scroll the selected card into view (after clicking its pin).
  useEffect(() => {
    if (selectedId) document.getElementById(`listing-${selectedId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  const shown = useMemo(() => {
    const list = listings.filter((l) => passes(l, filters, primaryMode));
    const by: Record<Sort, (l: MapListing) => number> = {
      commute: (l) => l.commute?.[primaryMode]?.minutes ?? Infinity,
      distance: (l) => l.distance_m ?? Infinity,
      price: (l) => l.price_monthly,
      rating: (l) => -(l.rating?.avg ?? 0),
    };
    // Stable sort: ties keep the server's distance order.
    return list.map((l, i) => ({ l, i })).sort((a, b) => by[sort](a.l) - by[sort](b.l) || a.i - b.i).map(({ l }) => l);
  }, [listings, filters, primaryMode, sort]);

  // Count for one option = listings passing every OTHER group's filters + this option.
  const count = (group: Group, test: (l: MapListing) => boolean) =>
    listings.filter((l) => passes(l, filters, primaryMode, group) && test(l)).length;

  const active = Object.entries(filters).filter(([k, v]) => v !== NO_FILTERS[k as keyof Filters]).length;
  const total = `${shown.length}${listings.length >= 500 && shown.length === listings.length ? "+" : ""}`;
  const places = `${total} ${shown.length === 1 ? "place" : "places"}`;
  const headline = filters.maxCommute
    ? `${places} under ${filters.maxCommute} min from work`
    : office ? `${places} near your office` : places;

  const sidebar = (
    <FilterPanel
      filters={filters} setFilters={setFilters} count={count} primaryMode={primaryMode}
      commuteChecked={commuteChecked} loggedIn={loggedIn} hasOffice={Boolean(office)}
    />
  );

  return (
    <div className="relative h-full md:flex md:gap-6 md:px-6 xl:px-8">
      {/* Filters: sidebar on wide screens. */}
      <aside className="hidden w-60 shrink-0 overflow-y-auto py-6 xl:block" aria-label="Filters">{sidebar}</aside>

      {/* Filters: drawer on smaller screens. */}
      {drawer && (
        <div className="fixed inset-0 z-40 xl:hidden" role="dialog" aria-modal="true" aria-label="Filters">
          <button className="absolute inset-0 bg-black/40" aria-label="Close filters" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-80 max-w-[88vw] overflow-y-auto bg-background p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="display text-lg font-extrabold">Filters</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setDrawer(false)} aria-label="Close filters"><CloseIcon /></button>
            </div>
            {sidebar}
            <button className="btn btn-primary mt-6 w-full" onClick={() => setDrawer(false)}>Show {shown.length} places</button>
          </div>
        </div>
      )}

      <section className={`absolute inset-0 z-10 overflow-y-auto bg-background px-4 md:static md:z-auto md:w-[30rem] md:shrink-0 md:px-0 xl:w-auto xl:flex-1 ${
        view === "map" ? "invisible md:visible" : ""
      }`}>
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 bg-background/95 py-4 backdrop-blur">
          <h1 className="display text-xl font-extrabold sm:text-2xl">{listings.length === 0 ? "No places match" : headline}</h1>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setDrawer(true)} className="btn btn-secondary btn-sm xl:hidden">
              <SlidersIcon className="h-4 w-4" /> Filters{active ? ` (${active})` : ""}
            </button>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort"
              className="input w-auto rounded-full py-1.5 pr-8 text-sm font-semibold">
              <option value="commute">Fastest commute</option>
              <option value="distance">Closest</option>
              <option value="price">Cheapest</option>
              <option value="rating">Top rated</option>
            </select>
          </div>
        </div>
        <LiveUpdates area={area} needsRefresh={needsRefresh} loggedIn={loggedIn} />
        {internship.from && internship.to && shown.some((l) => !isSublet(l)) && (
          <p className="mb-2 rounded-xl bg-surface px-3 py-2 text-xs text-muted">
            <span className="font-semibold text-warn">Tip:</span> agent listings don&apos;t say how long the lease is, and most are 12 months.
            Ask about a short-term lease, or filter to <button className="link" onClick={() => setFilters({ ...filters, sublet: true })}>intern sublets</button>, which show whether they fit your dates.
          </p>
        )}

        {listings.length > 0 && shown.length === 0 && (
          <div className="card my-6 p-6 text-center text-sm text-muted">
            No places match these filters.{" "}
            <button className="link" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>
          </div>
        )}
        {listings.length === 0 && <p className="py-6 text-sm text-muted">Try a bigger distance or budget.</p>}

        <ul className="divide-y divide-border">
          {shown.map((l) => (
            <ListingCard key={l.id} l={l} primaryMode={primaryMode} internship={internship}
              selected={selectedId === l.id} onHover={setHoveredId} />
          ))}
        </ul>
        {shown.length > 0 && (
          <p className="pt-3 pb-24 text-[11px] text-muted md:pb-6">Satellite imagery © Mapbox © OpenStreetMap © Maxar</p>
        )}
      </section>

      <div className="absolute inset-0 md:relative md:flex-1 md:py-6 xl:w-[420px] xl:flex-none">
        <div className="relative h-full w-full overflow-hidden md:rounded-2xl md:border md:border-border">
          <ListingsMap listings={shown} center={center} office={office}
            selectedId={selectedId} hoveredId={hoveredId} onSelect={setSelectedId} />
        </div>
      </div>

      {/* Phone only: switch between list and map. */}
      <button onClick={() => setView(view === "list" ? "map" : "list")}
        className="btn btn-primary fixed bottom-6 left-1/2 z-20 -translate-x-1/2 px-5 shadow-lg md:hidden">
        {view === "list" ? <><MapIcon className="h-4 w-4" /> Map</> : <><ListIcon className="h-4 w-4" /> List</>}
      </button>
    </div>
  );
}

function FilterPanel({ filters, setFilters, count, primaryMode, commuteChecked, loggedIn, hasOffice }: {
  filters: Filters; setFilters: (f: Filters) => void;
  count: (g: Group, t: (l: MapListing) => boolean) => number;
  primaryMode: Mode; commuteChecked: number; loggedIn: boolean; hasOffice: boolean;
}) {
  const set = (c: Partial<Filters>) => setFilters({ ...filters, ...c });
  const isCar = primaryMode === "drive";

  // Drive vs transit changes which commute times we fetch, so it's a new search (URL).
  function setMode(car: boolean) {
    const q = new URLSearchParams(window.location.search);
    q.set("car", car ? "1" : "0");
    window.location.search = q.toString();
  }

  const row = "flex cursor-pointer items-center justify-between gap-3 py-1 text-sm";
  const box = "h-[18px] w-[18px] shrink-0";
  const heading = "mb-2 text-sm font-bold";
  const pill = (on: boolean) => `flex-1 rounded-full border py-1.5 text-sm font-semibold ${on ? "border-brand bg-brand text-on-brand" : "border-border hover:bg-surface"}`;

  return (
    <div className="space-y-6">
      {hasOffice && (
        <div>
          <p className={heading}>How you get to work</p>
          <div className="flex gap-1.5">
            <button className={pill(!isCar)} onClick={() => setMode(false)}><TrainIcon className="mr-1 inline h-4 w-4" />Transit</button>
            <button className={pill(isCar)} onClick={() => setMode(true)}><CarIcon className="mr-1 inline h-4 w-4" />Car</button>
          </div>
        </div>
      )}

      {hasOffice && (
        <fieldset>
          <legend className={heading}>Commute {isCar ? "by car" : "by transit"}</legend>
          {loggedIn ? (
            <>
              {[0, 10, 20, 30].map((m) => (
                <label key={m} className={row}>
                  <span className="flex items-center gap-2.5">
                    <input type="radio" name="commute" className={box} checked={filters.maxCommute === m} onChange={() => set({ maxCommute: m })} />
                    {m === 0 ? "Any" : `Under ${m} min`}
                  </span>
                  {m > 0 && <span className="text-muted">{count("commute", (l) => (l.commute?.[primaryMode]?.minutes ?? Infinity) <= m)}</span>}
                </label>
              ))}
              <p className="hint mt-1">Times checked for the closest {commuteChecked}.</p>
            </>
          ) : (
            <p className="text-sm text-muted"><a href="/login" className="link">Log in</a> to see commute times.</p>
          )}
        </fieldset>
      )}

      <div className="h-px bg-border" />
      <fieldset>
        <legend className={heading}>Type of place</legend>
        <label className={row}><span className="flex items-center gap-2.5"><input type="checkbox" className={box} checked={filters.sublet} onChange={(e) => set({ sublet: e.target.checked })} />Intern sublets</span><span className="text-muted">{count("type", isSublet)}</span></label>
        <label className={row}><span className="flex items-center gap-2.5"><input type="checkbox" className={box} checked={filters.agent} onChange={(e) => set({ agent: e.target.checked })} />Agent listings</span><span className="text-muted">{count("type", (l) => !isSublet(l))}</span></label>
        <label className={row}><span className="flex items-center gap-2.5"><input type="checkbox" className={box} checked={filters.furnished} onChange={(e) => set({ furnished: e.target.checked })} />Furnished</span><span className="text-muted">{count("furnished", (l) => l.furnished === true)}</span></label>
      </fieldset>

      <div className="h-px bg-border" />
      <div>
        <p className={heading}>Bedrooms</p>
        <div className="flex gap-1.5">
          {[[-1, "Any"], [0, "Studio+"], [1, "1+"], [2, "2+"], [3, "3+"]].map(([v, label]) => (
            <button key={v} className={pill(filters.minBeds === v)} onClick={() => set({ minBeds: v as number })}>{label}</button>
          ))}
        </div>
      </div>

      <div className="h-px bg-border" />
      <fieldset>
        <legend className={heading}>How to contact</legend>
        <label className={row}><span className="flex items-center gap-2.5"><input type="checkbox" className={box} checked={filters.msg} onChange={(e) => set({ msg: e.target.checked })} />Message in app</span><span className="text-muted">{count("contact", isSublet)}</span></label>
        <label className={row}><span className="flex items-center gap-2.5"><input type="checkbox" className={box} checked={filters.email} onChange={(e) => set({ email: e.target.checked })} />Agent email</span><span className="text-muted">{count("contact", (l) => Boolean(l.contact_email))}</span></label>
        <label className={row}><span className="flex items-center gap-2.5"><input type="checkbox" className={box} checked={filters.phone} onChange={(e) => set({ phone: e.target.checked })} />Agent phone</span><span className="text-muted">{count("contact", (l) => Boolean(l.contact_phone))}</span></label>
      </fieldset>
    </div>
  );
}

// "1 bedroom" / "Studio" / "2 bedrooms"
function bedsWord(beds: number | null) {
  if (beds === 0) return "Studio";
  if (beds == null) return "Apartment";
  return `${beds} bedroom${beds === 1 ? "" : "s"}`;
}

function ListingCard({ l, primaryMode, internship, selected, onHover }: {
  l: MapListing; primaryMode: Mode; internship: Props["internship"]; selected: boolean; onHover: (id: string | null) => void;
}) {
  const sublet = isSublet(l);
  const drop = priceDrop(l.price_monthly, l.price_history);
  const [street, ...rest] = l.address.split(",").map((s) => s.trim());
  const unit = rest[0] && /^(unit|apt|#|suite|fl)/i.test(rest[0]) ? rest[0] : null;
  const details = [
    unit,
    l.bathrooms != null ? `${l.bathrooms} ba` : null,
    l.square_feet ? `${l.square_feet.toLocaleString()} sq ft` : null,
    l.furnished ? "Furnished" : null,
  ].filter(Boolean).join(" · ");
  const fit = internshipFit(internship.from, internship.to, l.available_from, l.available_to, sublet);
  const main = l.commute?.[primaryMode];
  const walk = l.commute?.walk;
  const ModeIcon = primaryMode === "drive" ? CarIcon : TrainIcon;
  const contact = sublet ? "Message in app" : l.contact_email ? "Agent replies by email" : l.contact_phone ? "Call or text the agent" : "Contact through Zillow";

  return (
    <li id={`listing-${l.id}`} onMouseEnter={() => onHover(l.id)} onMouseLeave={() => onHover(null)}
      className={`-mx-3 rounded-2xl px-3 transition-colors ${selected ? "bg-brand-soft/70" : ""}`}>
      <Link href={`/listings/${l.id}`} className="flex gap-4 py-4 sm:gap-5">
        {/* Photo, or a little map with a pin when there are none (most agent listings). */}
        <div className="relative h-32 w-32 shrink-0 overflow-hidden rounded-2xl sm:h-40 sm:w-48 xl:w-52">
          {l.cover_photo ? (
            <Image src={photoUrl(l.cover_photo)} alt="" fill sizes="208px" className="object-cover" />
          ) : (
            <div className="absolute inset-0 bg-surface">
              {/* Satellite picture of the block (credited under the list). */}
              {/* eslint-disable-next-line @next/next/no-img-element -- Mapbox already sizes the image */}
              <img src={satelliteUrl(l.lng, l.lat, { width: 208, height: 160, zoom: 17.2, pin: false, attribution: false, labels: false })}
                alt="" loading="lazy" className="h-full w-full object-cover" />
              <span className="absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-[70%] rotate-45 rounded-[50%_50%_0_50%] border-[3px] border-white bg-brand shadow-md" />
            </div>
          )}
          {(sublet || drop > 0) && (
            <span className="badge absolute top-2 left-2 bg-card text-foreground shadow-sm">{sublet ? "Intern sublet" : "Price dropped"}</span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate font-bold">{bedsWord(l.bedrooms)} · {street}</p>
            {l.rating && (
              <span className="flex shrink-0 items-center gap-1 text-sm"><Star filled className="h-3.5 w-3.5" />{l.rating.avg.toFixed(1)} <span className="text-muted">({l.rating.count})</span></span>
            )}
          </div>
          {details && <p className="truncate text-sm text-muted">{details}</p>}

          <div className="mt-1 flex flex-wrap gap-1.5">
            {main === null && <span className="chip text-muted"><ModeIcon className="h-3.5 w-3.5" /> No route</span>}
            {main && <span className="chip"><ModeIcon className="h-3.5 w-3.5" /> {minutesLabel(main.minutes)}</span>}
            {walk && walk.minutes <= MAX_WALK_MINUTES && <span className="chip font-medium"><WalkIcon className="h-3.5 w-3.5" /> {minutesLabel(walk.minutes)}</span>}
          </div>

          {fit && (
            <div className="mt-1.5 hidden sm:block">
              <div className="relative h-2 rounded-full bg-surface">
                <div className={`absolute inset-y-0 rounded-full ${fit.tone === "good" ? "bg-brand" : "bg-amber-400"}`} style={{ left: `${fit.available.left}%`, width: `${fit.available.width}%` }} />
                <div className="absolute -inset-y-[3px] rounded-full border-2 border-foreground" style={{ left: `${fit.stay.left}%`, width: `${fit.stay.width}%` }} />
              </div>
              <div className="mt-1 flex justify-between gap-2 text-xs">
                <span className="truncate text-muted">{fit.label}</span>
                <span className={`shrink-0 font-bold ${fit.tone === "good" ? "text-brand" : "text-warn"}`}>{fit.note}</span>
              </div>
            </div>
          )}

          <div className="mt-auto flex items-end justify-between gap-2 pt-1">
            <span className="hidden truncate text-xs text-muted sm:inline">{contact}</span>
            <p className="ml-auto text-right">
              {drop > 0 && <span className="mr-1.5 text-sm text-muted line-through">${(l.price_monthly + drop).toLocaleString()}</span>}
              <span className="display text-xl font-extrabold">${l.price_monthly.toLocaleString()}</span>
              <span className="text-sm text-muted"> /month</span>
            </p>
          </div>
        </div>
      </Link>
    </li>
  );
}
