"use client";
// Post a sublet: address, details, dates, photos.
//
// Photos go STRAIGHT from the browser to Supabase Storage (into the user's own folder),
// then the Server Action saves the listing with the photo paths. Sending photos through
// our server would hit the 1 MB Server Action limit and cost us bandwidth.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { MAX_PHOTOS, PHOTO_BUCKET } from "@/lib/photos";
import { createSublet } from "@/app/sublets/actions";
import AddressInput, { type Place } from "./AddressInput";
import { CameraIcon, CloseIcon } from "./Icons";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_SIDE = 1600; // px: plenty for a listing photo, about 300 KB as JPEG

// Shrink + re-encode a photo in the browser. Re-drawing it on a canvas also DROPS its
// EXIF metadata, which on phone photos often includes the exact GPS location.
async function resizeToJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read image"))), "image/jpeg", 0.85)
  );
}

export default function SubletForm({ userId }: { userId: string }) {
  const router = useRouter();
  const [place, setPlace] = useState<Place | null>(null);
  const resolveTyped = useRef<(() => Promise<Place | null>) | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  function onPickPhotos(list: FileList | null) {
    // Dropped files skip the picker's "accept" filter, so check the type here too.
    const picked = Array.from(list ?? []).filter((f) => PHOTO_TYPES.includes(f.type)).slice(0, MAX_PHOTOS - files.length);
    const next = [...files, ...picked];
    setFiles(next);
    setPreviews((old) => [...old, ...picked.map((f) => URL.createObjectURL(f))]);
    if (next.length >= MAX_PHOTOS) setError(`Up to ${MAX_PHOTOS} photos.`);
  }

  function removePhoto(i: number) {
    URL.revokeObjectURL(previews[i]);
    setFiles(files.filter((_, j) => j !== i));
    setPreviews(previews.filter((_, j) => j !== i));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = new FormData(e.currentTarget);
    const chosen = place ?? (await resolveTyped.current?.()) ?? null;
    if (!chosen) return setError("Pick the apartment's address from the suggestions.");
    if (!chosen.city || !chosen.state) return setError("Pick a full street address (with city and state).");

    const id = crypto.randomUUID();
    const supabase = createClient();
    const uploaded: string[] = [];

    try {
      // 1. Upload photos into  <your id>/<listing id>/  (storage rules allow only your own folder).
      for (let i = 0; i < files.length; i++) {
        setStatus(`Uploading photo ${i + 1} of ${files.length}…`);
        const path = `${userId}/${id}/${i}.jpg`;
        const { error: upErr } = await supabase.storage
          .from(PHOTO_BUCKET)
          .upload(path, await resizeToJpeg(files[i]), { contentType: "image/jpeg", upsert: false });
        if (upErr) throw new Error(`Photo ${i + 1} failed to upload: ${upErr.message}`);
        uploaded.push(path);
      }

      // 2. Save the listing (Server Action: validates everything again on the server).
      setStatus("Saving listing…");
      const minStay = String(form.get("minStay") ?? "");
      const result = await createSublet({
        id,
        address: chosen.label,
        city: chosen.city,
        state: chosen.state,
        zip: chosen.zip,
        lat: chosen.lat,
        lng: chosen.lng,
        price: Number(form.get("price")),
        bedrooms: Number(form.get("bedrooms")),
        bathrooms: Number(form.get("bathrooms")),
        furnished: form.get("furnished") === "on",
        availableFrom: String(form.get("availableFrom")),
        availableTo: String(form.get("availableTo")),
        minStayMonths: minStay ? Number(minStay) : null,
        description: String(form.get("description") ?? ""),
        allowedToSublet: form.get("allowed") === "on",
        photos: uploaded,
      });
      if (!result.ok) throw new Error(result.error);

      router.push(`/listings/${result.id}`);
    } catch (err) {
      // Clean up: don't leave orphaned photos in storage if saving failed.
      if (uploaded.length) await supabase.storage.from(PHOTO_BUCKET).remove(uploaded);
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setStatus(null);
    }
  }

  const section = "card space-y-4 p-5 sm:p-6";
  const heading = "text-base font-semibold";

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <div>
        <h1 className="display text-3xl font-extrabold">Post a sublet</h1>
        <p className="mt-1 text-muted">Leaving for the summer? List your place for interns moving to your city.</p>
      </div>

      <section className={section}>
        <h2 className={heading}>The place</h2>
        <div>
          <span className="label">Address</span>
          <AddressInput placeholder="Street address of the apartment" onChoose={setPlace} resolverRef={resolveTyped} />
          <p className="hint mt-1">Shown publicly so renters can see where it is.</p>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <label><span className="label">Rent / month</span>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">$</span>
              <input name="price" type="number" min={1} max={50000} step={1} required className="input pl-6" />
            </div></label>
          <label><span className="label">Bedrooms</span>
            <select name="bedrooms" className="input" defaultValue="1">
              <option value="0">Studio</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select></label>
          <label><span className="label">Bathrooms</span>
            <select name="bathrooms" className="input" defaultValue="1">
              {[1, 1.5, 2, 2.5, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select></label>
          <label><span className="label">Min stay</span>
            <input name="minStay" type="number" min={1} max={24} className="input" placeholder="Months" /></label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input name="furnished" type="checkbox" className="h-4 w-4" /> Furnished
        </label>
        <label className="block"><span className="label">Description</span>
          <textarea name="description" rows={5} maxLength={4000} className="input"
            placeholder="Roommates, laundry, nearest subway, what's included, house rules…" /></label>
      </section>

      <section className={section}>
        <h2 className={heading}>Dates</h2>
        <div className="grid grid-cols-2 gap-4">
          <label><span className="label">Available from</span>
            <input name="availableFrom" type="date" required className="input" /></label>
          <label><span className="label">Available until</span>
            <input name="availableTo" type="date" required className="input" /></label>
        </div>
      </section>

      <section className={section}>
        <h2 className={heading}>Photos</h2>
        {files.length < MAX_PHOTOS && (
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); onPickPhotos(e.dataTransfer.files); }}
            className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-border bg-surface px-4 py-8 text-center transition-colors hover:border-brand has-focus-visible:border-brand"
          >
            <CameraIcon className="h-7 w-7 text-brand" />
            <span className="font-medium">Add photos</span>
            <span className="hint">Click or drag here · JPG, PNG or WebP · up to {MAX_PHOTOS} · the first is the cover</span>
            <input type="file" accept={PHOTO_TYPES.join(",")} multiple className="sr-only"
              onChange={(e) => { onPickPhotos(e.target.files); e.target.value = ""; }} />
          </label>
        )}
        {previews.length > 0 && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {previews.map((src, i) => (
              <div key={src} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview */}
                <img src={src} alt={`Photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                <button type="button" onClick={() => removePhoto(i)} aria-label={`Remove photo ${i + 1}`}
                  className="absolute top-1 right-1 grid h-6 w-6 place-items-center rounded-full bg-black/70 text-xs text-white"><CloseIcon className="h-3.5 w-3.5" /></button>
                {i === 0 && <span className="badge absolute bottom-1 left-1 bg-black/70 text-white">Cover</span>}
              </div>
            ))}
          </div>
        )}
        <p className="hint">Photos are resized and their location data is removed before upload.</p>
      </section>

      <label className="flex items-start gap-2 text-sm">
        <input name="allowed" type="checkbox" required className="mt-0.5 h-4 w-4" />
        <span>I&apos;m allowed to sublet this place (my lease or landlord permits it).</span>
      </label>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button disabled={status !== null} className="btn btn-primary btn-lg w-full sm:w-auto">
        {status ?? "Post sublet"}
      </button>
    </form>
  );
}
