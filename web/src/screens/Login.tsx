import { useState } from "react";
import { supabase } from "../lib/supabase";

const field = "h-14 w-full rounded-xl border border-seam bg-rack px-4 text-[17px] placeholder:text-dim";

// Email + password: no email round trip, so it works inside the installed iOS app without custom SMTP.
export function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Email or password is wrong.");
  }

  return (
    <main className="flex min-h-dvh flex-col justify-end px-4 pb-[calc(24px+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
      <h1 className="text-[32px] font-bold leading-tight">Finance Tracker</h1>
      <p className="mt-2 text-[16px] text-muted">Sign in once; the app keeps you signed in.</p>
      <form onSubmit={signIn} className="mt-6 flex flex-col gap-3">
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" className={field} />
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" aria-label="Password" className={field} />
        <button type="submit" disabled={busy || !email.includes("@") || !password} className="h-14 w-full rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim">
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-[15px] text-alert">{error}</p>}
    </main>
  );
}
