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
import { prettyPhone, safeEmail, safePhone, safeWebsite } from "@/lib/contact";
import { photoUrl } from "@/lib/photos";
import { bedsLabel, findListingUrl, priceDrop } from "@/lib/format";
import { staticMapUrl } from "@/lib/staticMap";
import Building3D from "@/components/Building3D";
import Google3D from "@/components/Google3D";
import { createAdminClient } from "@/lib/supabase/admin";
import { ArrowLeftIcon } from "@/components/Icons";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fmtDate(d: string | null) {
  return d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
}

// Browser tab title: "$2,800/mo · 200 W 15th St · ApartmentInsider"
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return {};
  const supabase = await createClient();
  const { data } = await supabase.from("listings").select("price_monthly, address").eq("id", id).maybeSingle();
  return data ? { title: `$${data.price_monthly.toLocaleString()}/mo · ${data.address.split(",")[0]}` } : {};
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
  // "Ron Ovadia · Nest Seekers" (agent and brokerage, when RentCast has them)
  const listedBy = [l.contact_name, l.office_name].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ") || null;
  // The agent's own page if there is one, else the brokerage site. Neither is the
  // listing itself, so the label says what it is.
  const agentSite = safeWebsite(l.agent_website)
    ? { url: safeWebsite(l.agent_website)!, label: "Agent's website" }
    : safeWebsite(l.contact_website) ? { url: safeWebsite(l.contact_website)!, label: "Brokerage website" } : null;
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

  const mapUrl = l.lat != null && l.lng != null ? staticMapUrl(l.lng, l.lat) : null;
  // No photos (most agent listings)? Intro = a live 3D view circling the building:
  // Google Photorealistic 3D (billed per map load, capped per month), else Mapbox 3D.
  const show3D = photos.length === 0 && l.lat != null && l.lng != null;
  const useGoogle3D = show3D && Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY) &&
    Boolean((await createAdminClient().rpc("claim_api_request", {
      p_provider: "google3d", p_monthly_limit: Number(process.env.GOOGLE_3D_MONTHLY_LIMIT ?? 1000),
    })).data);
  // Mosaic of 1, 2, 3 or 5 photos (layouts that fill a grid evenly); the rest go in a strip below.
  const mosaicSize = photos.length >= 5 ? 5 : photos.length >= 3 ? 3 : photos.length;
  const mosaic = photos.slice(0, mosaicSize);
  const extra = photos.slice(mosaicSize);
  const gridLayout = { 5: "sm:grid-cols-4 sm:grid-rows-2", 3: "sm:grid-cols-3 sm:grid-rows-2", 2: "sm:grid-cols-2" }[mosaicSize] ?? "";

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Link href="/" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
          <ArrowLeftIcon className="h-4 w-4" /> Back to search
        </Link>

        {l.status !== "active" && (
          <p className="mb-4 rounded-lg bg-amber-100 px-4 py-2.5 text-sm text-amber-900">
            {l.status === "rented" ? "Marked as rented: hidden from search." : "No longer available."}
          </p>
        )}

        {/* Photos as a mosaic; no photos (most agent listings) = a map of the spot instead. */}
        {mosaic.length > 0 ? (
          <div className={`grid gap-2 overflow-hidden rounded-2xl ${mosaic.length > 1 ? `sm:h-[420px] ${gridLayout}` : ""}`}>
            {mosaic.map((p, i) => (
              <div key={p.url} className={`relative bg-surface ${
                mosaic.length === 1 ? "aspect-[16/9] max-h-[420px] w-full"
                : i === 0 ? `aspect-[4/3] sm:aspect-auto ${mosaicSize === 2 ? "" : "sm:col-span-2 sm:row-span-2"}`
                : "hidden sm:block"
              }`}>
                <Image src={photoUrl(p.url)} alt={`Photo ${i + 1} of ${l.address}`} fill
                  sizes={i === 0 ? "(max-width: 640px) 100vw, 600px" : "300px"} className="object-cover" priority={i === 0} />
              </div>
            ))}
          </div>
        ) : show3D && (
          <figure className="relative">
            {useGoogle3D
              ? <Google3D lng={l.lng} lat={l.lat} label={`3D view of the block around ${l.address}. Drag to look around.`} />
              : <Building3D lng={l.lng} lat={l.lat} label={`3D map of the block around ${l.address}. Drag to look around.`} />}
            <figcaption className="badge pointer-events-none absolute top-3 left-3 bg-card/90 text-foreground shadow-sm">3D view of the block · no photos yet</figcaption>
          </figure>
        )}
        {(extra.length > 0 || (mosaic.length > 1)) && (
          <div className="mt-2 flex gap-2 overflow-x-auto sm:hidden">
            {photos.slice(1).map((p, i) => (
              <div key={p.url} className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg">
                <Image src={photoUrl(p.url)} alt={`Photo ${i + 2}`} fill sizes="112px" className="object-cover" />
              </div>
            ))}
          </div>
        )}
        {extra.length > 0 && (
          <div className="mt-2 hidden gap-2 sm:grid sm:grid-cols-6">
            {extra.map((p, i) => (
              <div key={p.url} className="relative aspect-[4/3] overflow-hidden rounded-lg">
                <Image src={photoUrl(p.url)} alt={`Photo ${i + 6}`} fill sizes="180px" className="object-cover" />
              </div>
            ))}
          </div>
        )}

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-10">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="display text-4xl font-extrabold sm:text-5xl">
                  ${l.price_monthly.toLocaleString()}<span className="text-lg font-normal text-muted">/mo</span>
                </h1>
                {isSublet && <span className="badge badge-sublet">Sublet</span>}
                {drop > 0 && (
                  <span className="badge bg-emerald-100 text-emerald-800">
                    ↓ ${drop.toLocaleString()} below earlier price
                  </span>
                )}
              </div>
              <p className="mt-2 text-lg">{facts.join(" · ")}</p>
              <p className="text-muted">{l.address}</p>

            </div>

            {(l.available_from || l.available_to || l.min_stay_months) && (
              <dl className="card grid grid-cols-2 gap-4 p-5 text-sm sm:grid-cols-3">
                <div><dt className="text-muted">Move in</dt><dd className="font-medium">{fmtDate(l.available_from) ?? "Now"}</dd></div>
                <div><dt className="text-muted">Move out</dt><dd className="font-medium">{fmtDate(l.available_to) ?? "Open-ended"}</dd></div>
                {l.min_stay_months && (
                  <div><dt className="text-muted">Minimum stay</dt><dd className="font-medium">{l.min_stay_months} month{l.min_stay_months > 1 ? "s" : ""}</dd></div>
                )}
              </dl>
            )}

            {l.description && (
              <section>
                <h2 className="display mb-2 text-xl font-extrabold">About this place</h2>
                {/* Plain text: React escapes it, so user-written HTML can't run (no XSS). */}
                <p className="whitespace-pre-line leading-relaxed">{l.description}</p>
              </section>
            )}

            {mosaic.length > 0 && mapUrl && (
              <section>
                <h2 className="display mb-2 text-xl font-extrabold">Location</h2>
                {/* eslint-disable-next-line @next/next/no-img-element -- Mapbox already sizes the image */}
                <img src={mapUrl} alt={`Map of ${l.address}`} className="h-56 w-full rounded-2xl border border-border object-cover sm:h-72" />
              </section>
            )}

            <Reviews listingId={l.id} userId={userId} isOwner={isOwner} />
          </div>

          {/* Contact stays in view while scrolling on big screens. */}
          <aside className="lg:sticky lg:top-20 lg:self-start">
            {isOwner ? (
              <div className="card p-5">
                <h2 className="mb-3 font-semibold">You posted this</h2>
                <OwnerControls id={l.id} status={l.status} />
              </div>
            ) : (
              <section id="contact" className="card scroll-mt-20 space-y-4 p-5 text-sm shadow-sm">
                <h2 className="display text-xl font-extrabold">Contact</h2>

                {isSublet ? (
                  // Sublet poster is a user: chat in the app.
                  userId ? (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-soft font-semibold text-brand-ink">
                          {(poster?.name?.trim()[0] ?? "?").toUpperCase()}
                        </span>
                        <div>
                          <p className="font-medium">{poster?.name?.split(" ")[0] ?? "A member"}</p>
                          {poster?.edu_verified ? <VerifiedBadge school={poster.school_domain} /> : <p className="hint">Posted this sublet</p>}
                        </div>
                      </div>
                      <MessageButton listingId={l.id} />
                      <p className="hint">Chat inside ApartmentInsider: your email and phone stay private.</p>
                      <SafetyTips compact />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Link href="/login" className="btn btn-primary w-full">Log in to message the poster</Link>
                      <p className="hint">Messages stay inside ApartmentInsider.</p>
                    </div>
                  )
                ) : (
                  <>
                    {email && (
                      <EmailComposer to={email} agentName={l.contact_name} address={l.address}
                        price={l.price_monthly} senderName={profile?.name ?? null} />
                    )}
                    {phone && (
                      <div className="space-y-2">
                        {!email && <SafetyTips compact />}
                        <p><span className="font-medium">{l.contact_name ?? "Listing agent"}</span> · {prettyPhone(phone)}</p>
                        <div className="grid grid-cols-2 gap-2">
                          <a href={`tel:${phone}`} className="btn btn-secondary">Call</a>
                          <a href={`sms:${phone}`} className="btn btn-secondary">Text</a>
                        </div>
                        <p className="hint">Calling or texting shows the agent your phone number.</p>
                      </div>
                    )}
                    {listedBy && <p className="text-muted">Listed by <span className="font-medium text-foreground">{listedBy}</span></p>}
                    {!email && !phone && (
                      <p className="text-muted">
                        The listing agent didn&apos;t share direct contact details. Find the original listing online to contact them.
                      </p>
                    )}
                    <a className="btn btn-secondary w-full"
                      href={findListingUrl(l.address, l.mls_number)} target="_blank" rel="noopener noreferrer">
                      Find this listing online ↗
                    </a>
                    {agentSite && (
                      <a className="btn btn-ghost w-full" href={agentSite.url} target="_blank" rel="noopener noreferrer nofollow">
                        {agentSite.label} ↗
                      </a>
                    )}
                    <p className="hint">
                      {l.mls_number
                        ? `Searches the web for this address and its MLS listing number (${l.mls_name ? `${l.mls_name} ` : ""}#${l.mls_number}).`
                        : "Searches the web for this exact address and unit."}{" "}
                      It may be on Realtor.com, StreetEasy, Zillow or the agent&apos;s site.
                    </p>
                  </>
                )}

                <div className="border-t border-border pt-3">
                  <ReportButton listingId={l.id} alreadyReported={Boolean(myReport)} loggedIn={Boolean(userId)} />
                </div>
              </section>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
