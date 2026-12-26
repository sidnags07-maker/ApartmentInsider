"use client";
// Avatar button with a dropdown: My listings, Account, Log out.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckIcon, ChevronDownIcon } from "./Icons";

export default function UserMenu({ name, verified }: { name: string | null; verified: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const first = name?.trim().split(/\s+/)[0] || "Account";
  const initial = (name?.trim()[0] ?? "?").toUpperCase();

  // Close on a click outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const item = "block rounded-md px-3 py-2 text-left hover:bg-surface";
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu"
        className="flex items-center gap-1.5 rounded-full p-1 pr-2 hover:bg-surface">
        <span className="relative grid h-8 w-8 place-items-center rounded-full bg-foreground text-xs font-bold text-background">
          {initial}
          {verified && <span className="absolute -right-0.5 -bottom-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-brand text-white ring-2 ring-background" title="Verified student"><CheckIcon className="h-2.5 w-2.5" /></span>}
        </span>
        <span className="hidden max-w-28 truncate md:inline">{first}</span>
        <ChevronDownIcon className="h-4 w-4 text-muted" />
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 z-40 mt-2 w-48 p-1 text-sm shadow-lg" onClick={() => setOpen(false)}>
          <Link href="/my-listings" className={item} role="menuitem">My listings</Link>
          <Link href="/messages" className={item} role="menuitem">Messages</Link>
          <Link href="/account" className={item} role="menuitem">Account{!verified && <span className="ml-1 text-xs text-brand">· Get verified</span>}</Link>
          <div className="my-1 border-t border-border" />
          <form action="/auth/signout" method="post">
            <button className={`${item} w-full text-red-600`} role="menuitem">Log out</button>
          </form>
        </div>
      )}
    </div>
  );
}
