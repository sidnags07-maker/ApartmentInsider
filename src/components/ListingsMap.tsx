"use client";
// Interactive map of listings. Client component: maps need the browser (mouse, WebGL).
//
// The map is created ONCE. When the search changes, we only swap its data and move
// the camera, instead of destroying and rebuilding the whole map.
import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { bedsLabel, MAX_WALK_MINUTES, milesLabel, minutesLabel, MODE_ICON, MODE_NAME, priceDrop, shortPrice } from "@/lib/format";
import type { Commutes, Mode } from "@/lib/commute/types";
import { photoUrl } from "@/lib/photos";

export type MapListing = {
  id: string;
  source: string;
  address: string;
  price_monthly: number;
  bedrooms: number | null;
  bathrooms: number | null;
  property_type: string | null;
  square_feet: number | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  contact_website: string | null;
  price_history: { date: string; price: number }[] | null;
  lat: number;
  lng: number;
  distance_m: number | null;
  furnished: boolean | null;
  available_from: string | null; // sublets only
  available_to: string | null;
  cover_photo: string | null; // storage path
  commute?: Commutes; // only for the closest results, and only when logged in
  rating?: { avg: number; count: number }; // building-level reviews
};

export type Office = { lat: number; lng: number; radiusM: number };

type Props = {
  listings: MapListing[];
  center: [number, number]; // [lng, lat]
  office: Office | null;
  selectedId: string | null;
  hoveredId?: string | null; // card under the mouse: its pin gets highlighted
  onSelect: (id: string | null) => void;
};

// Map colors can't read CSS variables, so the brand colors are repeated here.
const BRAND = "#0b6e4f";
const INK = "#14213d";

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export default function ListingsMap({ listings, center, office, selectedId, hoveredId = null, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const popupRef = useRef<mapboxgl.Popup | null>(null);
  const byIdRef = useRef(new Map<string, MapListing>());
  const onSelectRef = useRef(onSelect);
  const [loaded, setLoaded] = useState(false);

  // Keep refs current so map event handlers (created once) see the latest values.
  useEffect(() => {
    onSelectRef.current = onSelect;
    byIdRef.current = new Map(listings.map((l) => [l.id, l]));
  });

  // 1. Create the map once.
  useEffect(() => {
    if (!containerRef.current) return;
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center,
      zoom: 11.5,
    });
    mapRef.current = map;
    map.addControl(new mapboxgl.NavigationControl(), "top-right");

    map.on("load", () => {
      // Office radius circle + office marker.
      map.addSource("office", { type: "geojson", data: EMPTY });
      map.addLayer({
        id: "office-radius",
        type: "fill",
        source: "office",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": BRAND, "fill-opacity": 0.07 },
      });
      map.addLayer({
        id: "office-radius-outline",
        type: "line",
        source: "office",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "line-color": BRAND, "line-width": 2, "line-dasharray": [2, 2] },
      });
      map.addLayer({
        id: "office-point",
        type: "circle",
        source: "office",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": INK,
          "circle-radius": 9,
          "circle-stroke-width": 3,
          "circle-stroke-color": "#fff",
        },
      });

      // Listings, clustered.
      map.addSource("listings", {
        type: "geojson",
        data: EMPTY,
        cluster: true,
        clusterRadius: 45,
        clusterMaxZoom: 14,
      });
      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "listings",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": ["step", ["get", "point_count"], "#3d4b6b", 25, "#27365a", 100, INK],
          "circle-radius": ["step", ["get", "point_count"], 16, 25, 22, 100, 30],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#fff",
        },
      });
      map.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "listings",
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-font": ["DIN Pro Medium", "Arial Unicode MS Bold"],
          "text-size": 13,
        },
        paint: { "text-color": "#fff" },
      });
      map.addLayer({
        id: "listing-points",
        type: "circle",
        source: "listings",
        filter: ["!", ["has", "point_count"]],
        paint: {
          // Agent listings white, sublets in the brand green so they stand out.
          "circle-color": ["case", ["get", "sublet"], BRAND, "#ffffff"],
          "circle-radius": 18,
          "circle-stroke-width": 1.5,
          "circle-stroke-color": ["case", ["get", "sublet"], "#ffffff", "#c9ced8"],
        },
      });
      map.addLayer({
        id: "listing-price",
        type: "symbol",
        source: "listings",
        filter: ["!", ["has", "point_count"]],
        layout: {
          "text-field": ["get", "priceLabel"],
          "text-font": ["DIN Pro Medium", "Arial Unicode MS Bold"],
          "text-size": 11,
          "text-allow-overlap": true,
        },
        paint: { "text-color": ["case", ["get", "sublet"], "#ffffff", INK] },
      });

      // Highlight ring for the card under the mouse (filter set in effect 5).
      map.addLayer({
        id: "listing-hover",
        type: "circle",
        source: "listings",
        filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": 22, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 3, "circle-stroke-color": INK },
      }, "listing-price");

      map.on("click", "clusters", (e) => {
        const feature = e.features?.[0];
        if (!feature) return;
        const source = map.getSource("listings") as mapboxgl.GeoJSONSource;
        source.getClusterExpansionZoom(feature.properties?.cluster_id, (err, zoom) => {
          if (err || zoom == null) return;
          map.easeTo({
            center: (feature.geometry as GeoJSON.Point).coordinates as [number, number],
            zoom,
          });
        });
      });

      map.on("click", "listing-points", (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (id) onSelectRef.current(String(id));
      });

      for (const layer of ["clusters", "listing-points"]) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }

      setLoaded(true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- create once; later center changes are handled below
  }, []);

  // 2. New search results: swap the data.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;

    (map.getSource("listings") as mapboxgl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: listings.map((l) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [l.lng, l.lat] },
        properties: { id: l.id, priceLabel: shortPrice(l.price_monthly), sublet: l.source === "user" },
      })),
    });

    (map.getSource("office") as mapboxgl.GeoJSONSource).setData(
      office
        ? {
            type: "FeatureCollection",
            features: [
              { type: "Feature", geometry: circlePolygon(office), properties: {} },
              { type: "Feature", geometry: { type: "Point", coordinates: [office.lng, office.lat] }, properties: {} },
            ],
          }
        : EMPTY
    );
  }, [listings, office, loaded]);

  // 3. Move the camera: fit the search circle, or fly to the default center.
  const [cLng, cLat] = center;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    if (office) {
      const ring = circlePolygon(office).coordinates[0];
      const bounds = ring.reduce(
        (b, p) => b.extend(p as [number, number]),
        new mapboxgl.LngLatBounds(ring[0] as [number, number], ring[0] as [number, number])
      );
      map.fitBounds(bounds, { padding: 40, duration: 800 });
    } else {
      map.flyTo({ center: [cLng, cLat], zoom: 11.5 });
    }
  }, [office, cLng, cLat, loaded]);

  // 4. Selected listing: open its popup (from a pin click OR a list click).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;

    // Close the old popup without triggering "deselect".
    const old = popupRef.current;
    popupRef.current = null;
    old?.remove();

    const listing = selectedId ? byIdRef.current.get(selectedId) : undefined;
    if (!listing) return;

    const popup = new mapboxgl.Popup({ offset: 18, maxWidth: "300px" })
      .setLngLat([listing.lng, listing.lat])
      .setDOMContent(buildPopup(listing))
      .addTo(map);
    popup.on("close", () => {
      if (popupRef.current === popup) onSelectRef.current(null); // user closed it
    });
    popupRef.current = popup;
    map.easeTo({ center: [listing.lng, listing.lat], duration: 500 });
  }, [selectedId, loaded]);

  // 5. Card hovered in the list: ring its pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    map.setFilter("listing-hover", ["==", ["get", "id"], hoveredId ?? ""]);
  }, [hoveredId, loaded]);

  // Wrapper fills the space; Mapbox's CSS forces its own container to position: relative.
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

// A circle on a map is really a 64-sided polygon.
function circlePolygon({ lat, lng, radiusM }: Office): GeoJSON.Polygon {
  const points: [number, number][] = [];
  const latDeg = radiusM / 111_320; // meters per degree of latitude
  const lngDeg = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180)); // shrinks toward the poles
  for (let i = 0; i <= 64; i++) {
    const angle = (i / 64) * 2 * Math.PI;
    points.push([lng + lngDeg * Math.cos(angle), lat + latDeg * Math.sin(angle)]);
  }
  return { type: "Polygon", coordinates: [points] };
}

// Builds the popup with DOM methods + textContent, never raw HTML strings,
// so text from the API can't inject scripts into our page (XSS).
function buildPopup(l: MapListing): HTMLElement {
  const root = el("div", "text-[#14213d] text-sm space-y-1 pr-4");
  if (l.cover_photo) {
    const img = document.createElement("img");
    img.src = photoUrl(l.cover_photo);
    img.alt = "";
    img.className = "mb-1 h-28 w-full rounded-lg object-cover";
    root.append(img);
  }
  root.append(el("div", "text-lg font-semibold", `$${l.price_monthly.toLocaleString()}/mo`));
  if (l.source === "user") {
    root.append(el("div", "text-emerald-800 font-medium", `Sublet · ${l.available_from} to ${l.available_to}`));
  }

  const details = [
    bedsLabel(l.bedrooms),
    l.bathrooms != null ? `${l.bathrooms} ba` : null,
    l.square_feet ? `${l.square_feet.toLocaleString()} sqft` : null,
    l.property_type,
  ].filter(Boolean);
  root.append(el("div", "text-gray-700", details.join(" · ")));
  root.append(el("div", "text-muted", l.address));
  if (l.distance_m != null) {
    root.append(el("div", "text-slate-600", `${milesLabel(l.distance_m)} from your office (straight line)`));
  }
  for (const [mode, leg] of Object.entries(l.commute ?? {}) as [Mode, Commutes[Mode]][]) {
    if (leg === undefined) continue;
    const text = leg === null
      ? `${MODE_ICON[mode]} No ${MODE_NAME[mode]} route`
      : `${MODE_ICON[mode]} ${minutesLabel(leg.minutes)} by ${MODE_NAME[mode]}${mode === "transit" ? " (weekday 8:30am)" : ""}`;
    if (mode === "walk" && leg && leg.minutes > MAX_WALK_MINUTES) continue;
    root.append(el("div", "text-gray-800", text));
  }

  const drop = priceDrop(l.price_monthly, l.price_history);
  if (drop > 0) {
    root.append(el("div", "text-green-700 font-medium", `↓ $${drop.toLocaleString()} below earlier asking price`));
  }

  // No raw emails/phones here: contacting goes through the listing page, which adds
  // the safety tips, the privacy notice, and strict checks on outside data.
  if (l.contact_name) root.append(el("div", "pt-1 text-gray-700", `Listed by ${l.contact_name}`));

  const buttons = el("div", "flex gap-2 mt-2");
  const contactLink = link(`/listings/${encodeURIComponent(l.id)}#contact`, l.source === "user" ? "Message" : "Contact");
  contactLink.className = "inline-block rounded-full bg-[#0b6e4f] px-3.5 py-1.5 font-semibold text-white no-underline hover:bg-[#095c42]";
  buttons.append(contactLink);
  const detailsLink = link(`/listings/${encodeURIComponent(l.id)}`, "Details");
  detailsLink.className = "inline-block rounded-full border border-slate-300 px-3 py-1.5 text-slate-900 no-underline hover:bg-slate-50";
  buttons.append(detailsLink);
  if (l.source !== "user") {
    // RentCast gives no listing URL, so deep-link to Zillow's page for this exact
    // address ("_rb" = "go straight to the property"), not a search results page.
    const zillow = link(`https://www.zillow.com/homes/${encodeURIComponent(l.address)}_rb/`, "Zillow ↗", true);
    zillow.className = "inline-block rounded-full border border-slate-300 px-3 py-1.5 text-slate-900 no-underline hover:bg-slate-50";
    buttons.append(zillow);
  }
  root.append(buttons);
  return root;
}

function el(tag: string, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text; // textContent = always plain text, never HTML
  return node;
}

function link(href: string, text: string, newTab = false) {
  const a = document.createElement("a");
  a.href = href;
  a.textContent = text;
  a.className = "block text-[#0b6e4f] underline";
  if (newTab) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}
