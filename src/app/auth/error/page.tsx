import Link from "next/link";

export default function AuthErrorPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
      <h1 className="text-xl font-semibold">Sign-in didn&apos;t work</h1>
      <p className="text-gray-500">The link may have expired or already been used.</p>
      <Link href="/login" className="underline">
        Back to login
      </Link>
    </main>
  );
}
