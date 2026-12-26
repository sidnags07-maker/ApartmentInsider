// Map and satellite pictures of one spot (Mapbox Static Images API, public token).
// Plain <img>, not next/image: Mapbox already sizes the picture for us.
const token = () => process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";
const at = (lng: number, lat: number) => `${lng.toFixed(5)},${lat.toFixed(5)}`;

export function staticMapUrl(lng: number, lat: number, { width = 800, height = 360, zoom = 14.5 } = {}) {
  const p = at(lng, lat);
  return `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/pin-l+0b6e4f(${p})/${p},${zoom},0/${width}x${height}@2x?access_token=${token()}`;
}

// Satellite photo of the block with street names and a pin: the listing "intro" when
// there are no photos. Mapbox draws its logo + attribution into the picture unless
// `attribution` is false (only where a Mapbox map with attribution is on the same screen).
export function satelliteUrl(lng: number, lat: number,
  { width = 1280, height = 600, zoom = 17.6, pin = true, attribution = true, labels = true } = {}) {
  const p = at(lng, lat);
  const overlay = pin ? `pin-l+0b6e4f(${p})/` : "";
  const extra = attribution ? "" : "&attribution=false&logo=false";
  return `https://api.mapbox.com/styles/v1/mapbox/${labels ? "satellite-streets-v12" : "satellite-v9"}/static/${overlay}${p},${zoom},0/${width}x${height}@2x?access_token=${token()}${extra}`;
}
