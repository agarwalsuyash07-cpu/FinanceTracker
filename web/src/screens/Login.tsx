import { useState } from "react";
import { supabase } from "../lib/supabase";

const field = "h-14 w-full rounded-xl border border-seam bg-rack px-4 text-[17px] placeholder:text-dim";
const primary = "h-14 w-full rounded-xl bg-paper text-[17px] font-bold text-ink disabled:bg-rack disabled:text-dim";

// Email one-time code: works inside the installed iOS app, unlike magic links that open Safari.
export function Login() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setBusy(false);
    if (error) setError(error.status === 429 ? "Too many codes requested. Wait a few minutes and try again." : "That email can't sign in here. Check the address.");
    else setSent(true);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: "email" });
    setBusy(false);
    if (error) setError("That code didn't work. Check it, or request a new one.");
  }

  return (
    <main className="flex min-h-dvh flex-col justify-end px-4 pb-[calc(24px+env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
      <h1 className="text-[32px] font-bold leading-tight">Finance Tracker</h1>
      <p className="mt-2 text-[16px] text-muted">
        {sent ? `Enter the code sent to ${email.trim()}.` : "Sign in with a code sent to your email."}
      </p>

      {!sent ? (
        <form onSubmit={send} className="mt-6 flex flex-col gap-3">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" aria-label="Email" className={field} />
          <button type="submit" disabled={busy || !email.includes("@")} className={primary}>
            {busy ? "Sending…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="mt-6 flex flex-col gap-3">
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="Code"
            aria-label="Code"
            className={`${field} font-num text-[28px] font-bold tracking-[0.2em]`}
          />
          <button type="submit" disabled={busy || code.length < 6} className={primary}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <button type="button" onClick={() => { setSent(false); setCode(""); }} className="min-h-11 font-semibold text-muted">
            Use a different email
          </button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-[15px] text-alert">{error}</p>}
    </main>
  );
}
