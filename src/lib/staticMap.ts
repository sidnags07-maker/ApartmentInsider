// A map picture for one spot (Mapbox Static Images API, public token).
// Plain <img>, not next/image: the picture is already sized for us by Mapbox.
export function staticMapUrl(lng: number, lat: number, { width = 800, height = 360, zoom = 14.5 } = {}) {
  const at = `${lng.toFixed(5)},${lat.toFixed(5)}`;
  const pin = `pin-l+0b6e4f(${at})`;
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${pin}/${at},${zoom},0/${width}x${height}@2x?access_token=${token}`;
}
