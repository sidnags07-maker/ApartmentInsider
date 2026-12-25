"use client";
// Interactive map of listings. Client component: maps need the browser (mouse, WebGL).
import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

export type MapListing = {
  id: string;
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
};

type Props = {
  listings: MapListing[];
  center: [number, number]; // [lng, lat]
};

export default function ListingsMap({ listings, center }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;
    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center,
      zoom: 11.5,
    });
    map.addControl(new mapboxgl.NavigationControl(), "top-right");

    const byId = new Map(listings.map((l) => [l.id, l]));

    map.on("load", () => {
      // GeoJSON: the standard format for map data. Note [lng, lat] order again.
      map.addSource("listings", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: listings.map((l) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [l.lng, l.lat] },
            properties: { id: l.id, priceLabel: shortPrice(l.price_monthly) },
          })),
        },
        cluster: true, // group nearby points
        clusterRadius: 45,
        clusterMaxZoom: 14,
      });

      // Cluster circles: bigger and darker when they hold more listings.
      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "listings",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": ["step", ["get", "point_count"], "#60a5fa", 25, "#3b82f6", 100, "#1d4ed8"],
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

      // Single listings: a price tag.
      map.addLayer({
        id: "listing-points",
        type: "circle",
        source: "listings",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": "#111827",
          "circle-radius": 17,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#fff",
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
        paint: { "text-color": "#fff" },
      });

      // Click a cluster: zoom in to split it apart.
      map.on("click", "clusters", (e) => {
        const feature = e.features?.[0];
        if (!feature) return;
        const clusterId = feature.properties?.cluster_id;
        const source = map.getSource("listings") as mapboxgl.GeoJSONSource;
        source.getClusterExpansionZoom(clusterId, (err, zoom) => {
          if (err || zoom == null) return;
          map.easeTo({
            center: (feature.geometry as GeoJSON.Point).coordinates as [number, number],
            zoom,
          });
        });
      });

      // Click a listing: show its details.
      map.on("click", "listing-points", (e) => {
        const feature = e.features?.[0];
        const listing = feature && byId.get(feature.properties?.id);
        if (!listing) return;
        new mapboxgl.Popup({ offset: 18, maxWidth: "300px" })
          .setLngLat([listing.lng, listing.lat])
          .setDOMContent(buildPopup(listing))
          .addTo(map);
      });

      for (const layer of ["clusters", "listing-points"]) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
    });

    // Clean up when the component goes away (avoids memory leaks).
    return () => map.remove();
  }, [listings, center]);

  // The wrapper fills the space; Mapbox's CSS forces its own container to
  // position: relative, so the container itself just fills the wrapper.
  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}

// $5,160 -> "$5.2k", $950 -> "$950"
function shortPrice(n: number) {
  return n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${n}`;
}

// Builds the popup with DOM methods + textContent, never raw HTML strings,
// so text from the API can't inject scripts into our page (XSS).
function buildPopup(l: MapListing): HTMLElement {
  const root = el("div", "text-black text-sm space-y-1 pr-4");

  root.append(el("div", "text-lg font-semibold", `$${l.price_monthly.toLocaleString()}/mo`));

  const details = [
    l.bedrooms === 0 ? "Studio" : l.bedrooms != null ? `${l.bedrooms} bd` : null,
    l.bathrooms != null ? `${l.bathrooms} ba` : null,
    l.square_feet ? `${l.square_feet.toLocaleString()} sqft` : null,
    l.property_type,
  ].filter(Boolean);
  root.append(el("div", "text-gray-700", details.join(" · ")));
  root.append(el("div", "text-gray-500", l.address));

  // Price drop, from RentCast's price history.
  const history = l.price_history ?? [];
  const highest = Math.max(l.price_monthly, ...history.map((h) => h.price));
  if (highest > l.price_monthly) {
    root.append(
      el("div", "text-green-700 font-medium", `↓ $${(highest - l.price_monthly).toLocaleString()} below earlier asking price`)
    );
  }

  // Contact info when we have it.
  const contact = el("div", "pt-1 space-y-0.5");
  if (l.contact_name) contact.append(el("div", "text-gray-700", l.contact_name));
  if (l.contact_phone) contact.append(link(`tel:${l.contact_phone}`, `📞 ${l.contact_phone}`));
  if (l.contact_email) contact.append(link(`mailto:${l.contact_email}`, `✉️ ${l.contact_email}`));
  if (l.contact_website && isHttpUrl(l.contact_website)) {
    contact.append(link(l.contact_website, "🌐 Website", true));
  }
  if (contact.childElementCount > 0) root.append(contact);

  // Always offer a way to find the full listing.
  const q = encodeURIComponent(`${l.address} for rent`);
  const find = link(`https://www.google.com/search?q=${q}`, "Find this listing →", true);
  find.className = "inline-block mt-2 rounded bg-black px-3 py-1.5 text-white no-underline";
  root.append(find);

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
  a.className = "block text-blue-700 underline";
  if (newTab) {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}

// Blocks "javascript:..." links hidden in data.
function isHttpUrl(value: string) {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}
