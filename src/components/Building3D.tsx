"use client";
// Listing intro when there are no photos: a live 3D view of the block (Mapbox Standard
// style: 3D buildings and landmarks) that slowly circles the building.
//
// - Works for every address (where Mapbox has no building heights you still get the
//   map in perspective with a pin).
// - Drag to look around; the orbit stops once you touch it.
// - Scroll-wheel zoom is off so scrolling the page never gets stuck in the map;
//   on phones it needs two fingers.
// - No orbit for people who turned on "reduce motion", and it stops rendering
//   when scrolled off screen (saves battery).
import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

const DEG_PER_SECOND = 6; // one full circle a minute

const REALISTIC = {
  lightPreset: "day",
  show3dFacades: true,                  // windows and wall detail
  colorBuildings: "hsl(32, 16%, 80%)",  // stone / concrete
  colorLand: "hsl(40, 8%, 88%)",        // pavement
  colorGreenspace: "hsl(105, 32%, 58%)",
  colorWater: "hsl(205, 55%, 62%)",
  colorRoads: "hsl(220, 6%, 62%)",
  roadsBrightness: 0.25,
  colorBuildingSelect: "#0b6e4f",       // the listing's building
  showPointOfInterestLabels: false,
};

export default function Building3D({ lng, lat, label }: { lng: number; lat: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;
    const map = new mapboxgl.Map({
      container: ref.current,
      style: "mapbox://styles/mapbox/standard",
      // Realistic look: windows/walls on buildings (facades), stone-colored buildings,
      // natural parks, water and pavement instead of the default pastel map colors.
      config: { basemap: REALISTIC },
      center: [lng, lat],
      zoom: 17.3,
      pitch: 62,
      bearing: -20,
      scrollZoom: false,
      cooperativeGestures: true,
      attributionControl: true,
    });
    map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), "top-right");
    // Navy pin (stands out on the green building), kept visible even behind 3D buildings.
    new mapboxgl.Marker({ color: "#14213d", occludedOpacity: 1 }).setLngLat([lng, lat]).addTo(map);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let orbiting = !reduce;
    let visible = true;
    let frame = 0;
    let last = 0;
    const spin = (t: number) => {
      if (last && orbiting && visible) map.setBearing(map.getBearing() + ((t - last) / 1000) * DEG_PER_SECOND);
      last = t;
      frame = requestAnimationFrame(spin);
    };
    map.on("load", () => {
      frame = requestAnimationFrame(spin);
      // Highlight the listing's own building (Mapbox Standard's "buildings" featureset).
      // Not every address has building data; then there's just the pin.
      map.once("idle", () => {
        try {
          const target = { featuresetId: "buildings", importId: "basemap" };
          const [hit] = map.queryRenderedFeatures(map.project([lng, lat]), { target });
          if (hit) map.setFeatureState(hit, { select: true });
        } catch { /* older style without featuresets: pin only */ }
      });
    });

    // Someone is looking around: stop the orbit for good.
    const stop = () => { orbiting = false; };
    map.on("dragstart", stop);
    map.on("pitchstart", (e) => { if (e.originalEvent) stop(); });
    map.on("rotatestart", (e) => { if (e.originalEvent) stop(); });
    map.on("zoomstart", (e) => { if (e.originalEvent) stop(); });

    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; last = 0; });
    io.observe(ref.current);

    return () => { cancelAnimationFrame(frame); io.disconnect(); map.remove(); };
  }, [lng, lat]);

  return <div ref={ref} role="region" aria-label={label} className="aspect-[16/9] max-h-[460px] w-full overflow-hidden rounded-2xl bg-surface sm:aspect-[21/9]" />;
}
