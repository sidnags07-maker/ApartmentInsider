"use client";
// Profile settings + .edu verification (send code, then enter code).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveProfile, sendEduCode, verifyEduCode } from "@/app/account/actions";

const input = "w-full rounded-md border border-gray-300 bg-transparent px-3 py-2 text-sm dark:border-gray-700";
const button = "rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black";

export function ProfileForm({ name, hasCar }: { name: string; hasCar: boolean }) {
  const [n, setN] = useState(name);
  const [car, setCar] = useState(hasCar);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      start(async () => { const r = await saveProfile(n, car); setMsg(r.ok ? r.message ?? "Saved." : r.error); });
    }}>
      <label className="block text-sm"><span className="mb-1 block font-medium">Name</span>
        <input value={n} onChange={(e) => setN(e.target.value)} maxLength={80} className={input} /></label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={car} onChange={(e) => setCar(e.target.checked)} />
        🚗 I have a car (search ranks by drive time by default)
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className={button}>Save</button>
        {msg && <span className="text-sm text-gray-500">{msg}</span>}
      </div>
    </form>
  );
}

export function EduVerifyForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await sendEduCode(email);
          setMsg(r.ok ? { text: r.message ?? "Code sent.", error: false } : { text: r.error, error: true });
          if (r.ok) setSent(true);
        });
      }}>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required
          placeholder="you@school.edu" className={`${input} flex-1`} aria-label="School email" />
        <button disabled={pending} className={button}>{sent ? "Send a new code" : "Send code"}</button>
      </form>

      {sent && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await verifyEduCode(code);
            setMsg(r.ok ? { text: r.message ?? "Verified!", error: false } : { text: r.error, error: true });
            if (r.ok) router.refresh(); // show the badge
          });
        }}>
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="6-digit code" className={`${input} w-40 tracking-widest`} aria-label="Verification code" />
          <button disabled={pending || code.length !== 6} className={button}>Verify</button>
        </form>
      )}
      {msg && <p className={`text-sm ${msg.error ? "text-red-500" : "text-green-600"}`}>{msg.text}</p>}
      <p className="text-xs text-gray-500">
        Your school email stays private. Others only see the badge and your school&apos;s domain (e.g. iu.edu).
      </p>
    </div>
  );
}
