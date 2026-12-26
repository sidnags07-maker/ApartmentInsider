import Link from "next/link";
import Logo from "@/components/Logo";

export default function AuthError() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo />
      <h1 className="text-xl font-semibold">Sign-in didn&apos;t work</h1>
      <p className="text-muted">The link may have expired or already been used.</p>
      <Link href="/login" className="btn btn-primary">Try again</Link>
    </main>
  );
}
