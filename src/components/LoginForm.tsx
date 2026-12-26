"use client";
// Login + sign-up form. "use client" because it reacts to typing and clicks.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm({ initialMode = "login" }: { initialMode?: "login" | "signup" }) {
  const supabase = createClient();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [name, setName] = useState("");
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
        // full_name is read by the handle_new_user trigger to fill profiles.name.
        options: { emailRedirectTo: callbackUrl(), data: { full_name: name.trim() } },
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
    <div className="w-full max-w-sm space-y-6">
      <div className="space-y-1 text-center">
        <h1 className="display text-3xl font-extrabold">
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="text-sm text-muted">
          {mode === "login" ? "Log in to see commute times and your messages." : "Free for students and new grads."}
        </p>
      </div>

      <button onClick={handleGoogle} className="btn btn-secondary w-full py-2.5">
        Continue with Google
      </button>

      <div className="flex items-center gap-3 text-xs text-muted">
        <div className="h-px flex-1 bg-border" />
        or with email
        <div className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleEmail} className="space-y-3">
        {mode === "signup" && (
          <label className="block">
            <span className="label">Name</span>
            <input required maxLength={80} autoComplete="name" value={name}
              onChange={(e) => setName(e.target.value)} className="input py-2.5" />
          </label>
        )}
        <label className="block">
          <span className="label">Email</span>
          <input type="email" required autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} className="input py-2.5" />
        </label>
        <label className="block">
          <span className="label">Password</span>
          <input type="password" required minLength={6} value={password}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            onChange={(e) => setPassword(e.target.value)} className="input py-2.5" />
        </label>
        <button type="submit" disabled={loading} className="btn btn-primary w-full py-2.5">
          {loading ? "One moment…" : mode === "login" ? "Log in" : "Create account"}
        </button>
      </form>

      {message && <p className="rounded-lg bg-surface px-3 py-2 text-center text-sm">{message}</p>}

      <p className="text-center text-sm text-muted">
        {mode === "login" ? "No account yet? " : "Already have an account? "}
        <button
          onClick={() => {
            setMode(mode === "login" ? "signup" : "login");
            setMessage(null);
          }}
          className="link"
        >
          {mode === "login" ? "Sign up" : "Log in"}
        </button>
      </p>
    </div>
  );
}
