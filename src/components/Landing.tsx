// Landing page for logged-out visitors who haven't searched yet. Server Component.
import Link from "next/link";
import SiteHeader from "./SiteHeader";
import HeroSearch from "./HeroSearch";
import Logo from "./Logo";
import { ChatIcon, TrainIcon } from "./Icons";

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3" />
    </svg>
  );
}

const FEATURES = [
  { icon: <TrainIcon />, title: "Ranked by commute", text: "Door-to-door times by transit, car or on foot, so you know how your mornings will actually go." },
  { icon: <CalendarIcon />, title: "Fits your dates", text: "Enter your internship dates and see which places cover your whole stay, and which miss a week." },
  { icon: <ChatIcon />, title: "Sublets from interns", text: "Furnished places from people leaving for the summer. Chat in the app, keep your number private." },
];

export default function Landing() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden px-4 pt-20 pb-24 text-center sm:pt-28">
          {/* The logo's commute rings, huge and faint, behind the headline. */}
          <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 h-[44rem] w-[44rem] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-brand/15" />
          <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-brand/20" />
          <div className="relative">
            <h1 className="display mx-auto max-w-4xl text-5xl font-extrabold sm:text-7xl">
              Live close to <span className="text-brand">your internship.</span>
            </h1>
            <p className="mx-auto mt-6 mb-10 max-w-xl text-lg text-muted">
              Starting somewhere new this summer? Search by your office and see where you can live,
              how long the commute is, and whether it fits your dates.
            </p>
            <HeroSearch />
          </div>
        </section>

        <section className="mx-auto grid max-w-5xl gap-10 border-t border-border px-4 py-16 sm:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title}>
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand-ink">{f.icon}</div>
              <h2 className="display text-xl font-extrabold">{f.title}</h2>
              <p className="mt-2 text-muted">{f.text}</p>
            </div>
          ))}
        </section>

        <section className="px-4 pb-24">
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 rounded-3xl bg-[#0b4d38] px-8 py-12 text-white sm:flex-row sm:px-12">
            <div>
              <h2 className="display text-3xl font-extrabold">Leaving your place for the summer?</h2>
              <p className="mt-2 text-[#cfeee0]">Post it for interns moving to your city. Free, and you choose who you talk to.</p>
            </div>
            <Link href="/login?mode=signup" className="btn btn-lg shrink-0 bg-white text-[#0b4d38] hover:bg-[#e7f3ee]">Post your place</Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-border px-4 py-8 text-sm text-muted">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 sm:flex-row">
          <Logo />
          <p>Listing data from RentCast. Built for interns, by an intern.</p>
        </div>
      </footer>
    </div>
  );
}
