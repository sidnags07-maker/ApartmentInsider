"use client";
// Listing intro: Google Photorealistic 3D Maps (real, photo-textured buildings), slowly
// circling the listing. Same behavior as the Mapbox version:
// - drag/zoom to look around; the orbit stops once you touch it
// - no orbit with "reduce motion"; pauses while scrolled off screen
// - if Google fails (no key, key refused, script blocked), it switches to the Mapbox 3D view.
// Google's terms: no Mapbox map on the same screen, so Mapbox only appears INSTEAD of it.
import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps, onGoogleAuthFailure } from "@/lib/googleMaps";
import Building3D from "./Building3D";

type Props = { lng: number; lat: number; label: string };
const ORBIT_MS = 60_000; // one full circle a minute
const PIN_ALTITUDE = 45; // meters above ground: above most rooftops, aimed at by the camera

// Minimal shapes of the maps3d classes we use (the library has no bundled types here).
type Camera = { center: { lat: number; lng: number; altitude: number }; range: number; tilt: number; heading: number };
type Map3D = HTMLElement & {
  flyCameraAround(o: { camera: Camera; durationMillis: number; repeatCount?: number }): void;
  stopCameraAnimation(): void;
};
type Maps3dLib = {
  Map3DElement: new (o: Record<string, unknown>) => Map3D;
  Marker3DElement: new (o: Record<string, unknown>) => HTMLElement;
};
type MarkerLib = { PinElement: new (o: Record<string, unknown>) => HTMLElement };

export default function Google3D(props: Props) {
  const { lng, lat, label } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: Map3D | null = null;
    let cancelled = false;
    const offAuth = onGoogleAuthFailure(() => setFailed(true));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let orbiting = !reduce;
    // Aim at the pin (not street level) so it stays centered; 650 m back clears downtown towers.
    const camera: Camera = { center: { lat, lng, altitude: PIN_ALTITUDE }, range: 650, tilt: 62, heading: 20 };
    const orbit = () => { if (map && orbiting) map.flyCameraAround({ camera, durationMillis: ORBIT_MS, repeatCount: 1000 }); };
    const stop = () => { orbiting = false; map?.stopCameraAnimation(); };
    let io: IntersectionObserver | null = null;

    loadGoogleMaps()
      .then((g) => Promise.all([
        g.maps.importLibrary("maps3d") as Promise<Maps3dLib>,
        g.maps.importLibrary("marker") as Promise<MarkerLib>,
      ]))
      .then(([{ Map3DElement, Marker3DElement }, { PinElement }]) => {
        if (cancelled || !ref.current) return;
        // SATELLITE = photo-real without Google's shop/restaurant labels (HYBRID adds them).
        map = new Map3DElement({ ...camera, mode: "SATELLITE", defaultUIHidden: true });
        map.setAttribute("aria-label", label);
        // Evergreen pin floating above the rooftops, with a line down to the building.
        const marker = new Marker3DElement({ position: { lat, lng, altitude: PIN_ALTITUDE }, altitudeMode: "RELATIVE_TO_GROUND", extruded: true, drawsWhenOccluded: true }); // visible even behind taller towers
        marker.append(new PinElement({ background: "#0b6e4f", borderColor: "#ffffff", glyphColor: "#ffffff", scale: 1.4 }));
        map.append(marker);
        map.style.width = "100%";
        map.style.height = "100%";
        ref.current.append(map);
        // Any touch, click or wheel = the person is exploring: stop circling for good.
        for (const ev of ["pointerdown", "wheel", "touchstart"]) map.addEventListener(ev, stop, { passive: true, once: true });
        map.addEventListener("gmp-steadychange", function first() { orbit(); map?.removeEventListener("gmp-steadychange", first); });
        io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) map?.stopCameraAnimation(); else orbit(); });
        io.observe(ref.current);
      })
      .catch((err) => { console.warn("Google 3D unavailable, using Mapbox:", err.message); if (!cancelled) setFailed(true); });

    return () => { cancelled = true; offAuth(); io?.disconnect(); map?.remove(); };
  }, [lng, lat, label]);

  if (failed) return <Building3D {...props} />;
  return <div ref={ref} className="aspect-[16/9] max-h-[460px] w-full overflow-hidden rounded-2xl bg-surface sm:aspect-[21/9]" />;
}
