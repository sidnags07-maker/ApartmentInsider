// Photos live in the public "listing-photos" Storage bucket. The database stores the
// PATH ("<user id>/<listing id>/0.jpg"); this turns it into a URL anyone can load.
export const PHOTO_BUCKET = "listing-photos";
export const MAX_PHOTOS = 8;

export function photoUrl(path: string) {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PHOTO_BUCKET}/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}
