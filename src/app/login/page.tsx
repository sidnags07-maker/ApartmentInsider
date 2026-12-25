"use client";
// Login + sign-up page. "use client" because it reacts to typing and clicks.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const supabase = createClient();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Where Supabase/Google send the user back after confirming who they are.
  const callbackUrl = () => `${window.location.origin}/auth/callback`;

  async function handleEmail(e: React.FormEvent) {
    e.preventDefault(); // stop the browser from reloading the page
    setLoading(true);
    setMessage(null);

    if (mode === "signup") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: callbackUrl() },
      });
      setMessage(
        error ? error.message : "Check your email for a confirmation link."
      );
    } else {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        setMessage(error.message);
      } else {
        router.push("/");
        router.refresh(); // re-render server components with the new login
      }
    }
    setLoading(false);
  }

  async function handleGoogle() {
    // Sends the user to Google. Google sends them to Supabase,
    // and Supabase sends them to /auth/callback with a one-time code.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
    if (error) setMessage(error.message);
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <h1 className="text-2xl font-semibold text-center">
          {mode === "login" ? "Log in to ApartmentInsider" : "Create your account"}
        </h1>

        <button
          onClick={handleGoogle}
          className="w-full rounded-md border border-gray-300 py-2 font-medium hover:bg-gray-50 dark:hover:bg-gray-900"
        >
          Continue with Google
        </button>

        <div className="flex items-center gap-3 text-sm text-gray-500">
          <div className="h-px flex-1 bg-gray-300" />
          or
          <div className="h-px flex-1 bg-gray-300" />
        </div>

        <form onSubmit={handleEmail} className="space-y-3">
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 bg-transparent"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 bg-transparent"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-black py-2 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {loading ? "..." : mode === "login" ? "Log in" : "Sign up"}
          </button>
        </form>

        {message && <p className="text-center text-sm">{message}</p>}

        <p className="text-center text-sm text-gray-500">
          {mode === "login" ? "No account yet? " : "Already have an account? "}
          <button
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setMessage(null);
            }}
            className="underline"
          >
            {mode === "login" ? "Sign up" : "Log in"}
          </button>
        </p>
      </div>
    </main>
  );
}
