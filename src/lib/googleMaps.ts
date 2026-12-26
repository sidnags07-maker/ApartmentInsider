// Loads the Google Maps JavaScript API once, in the browser, with the BROWSER key
// (NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY). That key is visible in the page by design, so
// in Google Cloud it must be restricted to:
//   - Application restrictions: Websites -> http://localhost:3000/* (+ the real domain later)
//   - API restrictions: Maps JavaScript API only
// The server key (GOOGLE_MAPS_API_KEY, Routes) is never sent to the browser.

type GoogleNS = { maps: { importLibrary: (name: string) => Promise<unknown> } };
declare global {
  interface Window { google?: GoogleNS; gm_authFailure?: () => void; __aiMapsReady?: () => void }
}

let loading: Promise<GoogleNS> | null = null;
const authListeners = new Set<() => void>();

export const browserKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? "";

/** Called when Google rejects the key (wrong key, website not allowed, billing...). */
export function onGoogleAuthFailure(fn: () => void) {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
}

export function loadGoogleMaps(): Promise<GoogleNS> {
  if (!browserKey) return Promise.reject(new Error("No NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY"));
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google);
  loading ??= new Promise<GoogleNS>((resolve, reject) => {
    window.gm_authFailure = () => authListeners.forEach((fn) => fn()); // Google calls this global
    window.__aiMapsReady = () => resolve(window.google!);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(browserKey)}&v=beta&loading=async&callback=__aiMapsReady`;
    s.async = true;
    s.onerror = () => { loading = null; reject(new Error("Google Maps script failed to load")); };
    document.head.appendChild(s);
  });
  return loading;
}
