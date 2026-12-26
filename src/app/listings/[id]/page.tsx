// /listings/<id>: full details for one listing (RentCast or sublet).
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SiteHeader from "@/components/SiteHeader";
import OwnerControls from "@/components/OwnerControls";
import MessageButton from "@/components/MessageButton";
import EmailComposer from "@/components/EmailComposer";
import ReportButton from "@/components/ReportButton";
import SafetyTips from "@/components/SafetyTips";
import Reviews from "@/components/Reviews";
import VerifiedBadge from "@/components/VerifiedBadge";
import { prettyPhone, safeEmail, safePhone } from "@/lib/contact";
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

  // Contact details come from outside data: only use them if they pass strict checks.
  const email = safeEmail(l.contact_email);
  const phone = safePhone(l.contact_phone);
  const [{ data: profile }, { data: myReport }, { data: poster }] = userId
    ? await Promise.all([
        supabase.from("profiles").select("name").eq("id", userId).single(),
        supabase.from("listing_reports").select("id").eq("listing_id", id).eq("reporter_id", userId).maybeSingle(),
        // Sublet poster's badge (profiles are readable by logged-in users).
        l.owner_id
          ? supabase.from("profiles").select("name, edu_verified, school_domain").eq("id", l.owner_id).maybeSingle()
          : Promise.resolve({ data: null }),
      ])
    : [{ data: null }, { data: null }, { data: null }];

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
        ) : (
          <section id="contact" className="scroll-mt-4 space-y-3 rounded-md border border-gray-200 p-4 text-sm dark:border-gray-800">
            <h2 className="text-lg font-semibold">Contact</h2>

            {isSublet ? (
              // Sublet poster is a user: chat in the app.
              userId ? (
                <div className="space-y-2">
                  <p className="flex flex-wrap items-center gap-2">
                    Posted by {poster?.name?.split(" ")[0] ?? "a member"}
                    {poster?.edu_verified && <VerifiedBadge school={poster.school_domain} />}
                  </p>
                  <MessageButton listingId={l.id} />
                  <p className="text-xs text-gray-500">Chat inside ApartmentInsider: your email and phone stay private.</p>
                  <SafetyTips compact />
                </div>
              ) : (
                <p><Link href="/login" className="text-blue-600 hover:underline">Log in</Link> to message the poster.</p>
              )
            ) : (
              <>
                {email && (
                  <EmailComposer to={email} agentName={l.contact_name} address={l.address}
                    price={l.price_monthly} senderName={profile?.name ?? null} />
                )}
                {phone && (
                  <div className="space-y-1">
                    {!email && <SafetyTips compact />}
                    <p>{l.contact_name ?? "Listing agent"}: {prettyPhone(phone)}</p>
                    <div className="flex gap-2">
                      <a href={`tel:${phone}`} className="rounded-md border border-gray-300 px-3 py-1.5 dark:border-gray-700">📞 Call</a>
                      <a href={`sms:${phone}`} className="rounded-md border border-gray-300 px-3 py-1.5 dark:border-gray-700">💬 Text</a>
                    </div>
                    <p className="text-xs text-gray-500">Calling or texting shows the agent your phone number.</p>
                  </div>
                )}
                {!email && !phone && (
                  <p className="text-gray-600 dark:text-gray-400">
                    The listing agent didn&apos;t share direct contact details. You can reach them through Zillow.
                  </p>
                )}
                <a className="inline-block rounded-md border border-gray-300 px-3 py-1.5 dark:border-gray-700"
                  href={`https://www.zillow.com/homes/${encodeURIComponent(l.address)}_rb/`} target="_blank" rel="noopener noreferrer">
                  Contact on Zillow ↗
                </a>
              </>
            )}

            <div className="border-t border-gray-200 pt-3 dark:border-gray-800">
              <ReportButton listingId={l.id} alreadyReported={Boolean(myReport)} loggedIn={Boolean(userId)} />
            </div>
          </section>
        )}
        <Reviews listingId={l.id} userId={userId} isOwner={isOwner} />
      </main>
    </div>
  );
}
