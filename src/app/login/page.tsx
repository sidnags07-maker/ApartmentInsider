// /login (and /login?mode=signup): brand panel + the login form.
import Link from "next/link";
import Logo from "@/components/Logo";
import LoginForm from "@/components/LoginForm";

export const metadata = { title: "Log in" };

const POINTS = [
  "Door-to-door commute times by transit, car and on foot",
  "Sublets from interns leaving for the summer",
  "See at a glance if a place fits your internship dates",
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  return (
    <main className="grid min-h-screen flex-1 lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-[#0b4d38] p-10 text-white lg:flex">
        {/* The commute ring from the logo, big, as decoration. */}
        <span aria-hidden="true" className="pointer-events-none absolute -right-40 -bottom-40 h-[34rem] w-[34rem] rounded-full border-[3px] border-dashed border-[#7ad3ae]/40" />
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -bottom-16 h-[22rem] w-[22rem] rounded-full border-[3px] border-dashed border-[#7ad3ae]/25" />
        <Link href="/" className="relative"><Logo light /></Link>
        <div className="relative space-y-6">
          <h2 className="display max-w-md text-5xl font-extrabold">Housing near your internship, without the guesswork.</h2>
          <ul className="space-y-3 text-[#cfeee0]">
            {POINTS.map((p) => <li key={p} className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7ad3ae]" />{p}</li>)}
          </ul>
        </div>
        <p className="relative text-sm text-[#a7dcc6]">Free for students and new grads.</p>
      </div>
      <div className="flex flex-col items-center justify-center gap-8 p-6">
        <Link href="/" className="lg:hidden"><Logo /></Link>
        <LoginForm initialMode={mode === "signup" ? "signup" : "login"} />
      </div>
    </main>
  );
}
