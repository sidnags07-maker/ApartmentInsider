// /listings/<id>: full details for one listing (RentCast or sublet).
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import OwnerControls from "@/components/OwnerControls";
import MessageButton from "@/components/MessageButton";
import { photoUrl } from "@/lib/photos";
import { bedsLabel, priceDrop } from "@/lib/format";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fmtDate(d: string | null) {
  return d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
}

// Next 16: params is a Promise.
export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub ?? null;

  // RLS decides what we can see: active listings for everyone, plus your own in any status.
  const { data: l } = await supabase
    .from("listings")
    .select("*, listing_photos (url, position)")
    .eq("id", id)
    .maybeSingle();
  if (!l) notFound();

  const photos = [...(l.listing_photos ?? [])].sort((a, b) => a.position - b.position);
  const isOwner = userId !== null && l.owner_id === userId;
  const isSublet = l.source === "user";
  const drop = priceDrop(l.price_monthly, l.price_history);
  const facts = [
    bedsLabel(l.bedrooms),
    l.bathrooms != null ? `${l.bathrooms} ba` : null,
    l.square_feet ? `${l.square_feet.toLocaleString()} sqft` : null,
    l.furnished ? "Furnished" : l.furnished === false ? "Unfurnished" : null,
    l.property_type,
  ].filter(Boolean);

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-6 p-6">
        <Link href="/" className="text-sm text-blue-600 hover:underline">← Back to search</Link>

        {l.status !== "active" && (
          <p className="rounded-md bg-yellow-100 px-3 py-2 text-sm text-yellow-900">
            {l.status === "rented" ? "Marked as rented: hidden from search." : "No longer available."}
          </p>
        )}

        {photos.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map((p, i) => (
              <div key={p.url} className={`relative aspect-[4/3] overflow-hidden rounded ${i === 0 ? "col-span-2 row-span-2" : ""}`}>
                <Image src={photoUrl(p.url)} alt={`Photo ${i + 1} of ${l.address}`} fill
                  sizes="(max-width: 768px) 100vw, 768px" className="object-cover" priority={i === 0} />
              </div>
            ))}
          </div>
        )}

        <div>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-3xl font-semibold">${l.price_monthly.toLocaleString()}/mo</h1>
            {isSublet && <span className="rounded bg-purple-100 px-2 py-0.5 text-xs font-medium text-purple-800">Sublet</span>}
            {drop > 0 && <span className="text-sm text-green-600">↓ ${drop.toLocaleString()} below earlier price</span>}
          </div>
          <p className="text-gray-600 dark:text-gray-400">{facts.join(" · ")}</p>
          <p className="mt-1">{l.address}</p>
        </div>

        {(l.available_from || l.available_to || l.min_stay_months) && (
          <div className="rounded-md border border-gray-200 p-4 text-sm dark:border-gray-800">
            <p><strong>Available:</strong> {fmtDate(l.available_from) ?? "now"} to {fmtDate(l.available_to) ?? "open-ended"}</p>
            {l.min_stay_months && <p><strong>Minimum stay:</strong> {l.min_stay_months} month{l.min_stay_months > 1 ? "s" : ""}</p>}
          </div>
        )}

        {l.description && (
          <div>
            <h2 className="mb-1 font-semibold">About this place</h2>
            {/* Plain text: React escapes it, so user-written HTML can't run (no XSS). */}
            <p className="whitespace-pre-line text-sm">{l.description}</p>
          </div>
        )}

        {isOwner ? (
          <div className="rounded-md border border-gray-200 p-4 dark:border-gray-800">
            <h2 className="mb-2 font-semibold">You posted this</h2>
            <OwnerControls id={l.id} status={l.status} />
          </div>
        ) : isSublet ? (
          <div className="rounded-md border border-gray-200 p-4 text-sm dark:border-gray-800">
            {userId ? (
              <div className="space-y-2">
                <MessageButton listingId={l.id} />
                <p className="text-xs text-gray-500">Chat inside ApartmentInsider: your email and phone stay private.</p>
              </div>
            ) : (
              <><Link href="/login" className="text-blue-600 hover:underline">Log in</Link> to message the poster.</>
            )}
          </div>
        ) : (
          <div className="space-y-1 rounded-md border border-gray-200 p-4 text-sm dark:border-gray-800">
            <h2 className="mb-1 font-semibold">Contact</h2>
            {l.contact_name && <p>{l.contact_name}</p>}
            {l.contact_phone && <p><a className="text-blue-600 hover:underline" href={`tel:${l.contact_phone}`}>📞 {l.contact_phone}</a></p>}
            {l.contact_email && <p><a className="text-blue-600 hover:underline" href={`mailto:${l.contact_email}`}>✉️ {l.contact_email}</a></p>}
            <a className="mt-2 inline-block rounded bg-black px-3 py-1.5 text-white dark:bg-white dark:text-black"
              href={`https://www.zillow.com/homes/${encodeURIComponent(l.address)}_rb/`} target="_blank" rel="noopener noreferrer">
              View on Zillow →
            </a>
          </div>
        )}
      </main>
    </div>
  );
}
