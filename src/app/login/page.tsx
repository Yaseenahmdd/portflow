"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { tap, toggle, success as hapticSuccess, destructive as hapticError } from "@/lib/haptics";
import { useRouter } from "next/navigation";
import { getSafeNextPath } from "@/lib/safe-redirect";
import { USERNAME_PATTERN, normalizeUsername, usernameToEmail } from "@/lib/username";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const router = useRouter();

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");

    if (!USERNAME_PATTERN.test(normalizeUsername(username))) {
      hapticError();
      setError("Username must be 3-30 characters: letters, numbers, dot, dash or underscore.");
      setLoading(false);
      return;
    }

    const email = usernameToEmail(username);
    const supabase = createClient();

    if (mode === "login") {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        hapticError();
        setError(signInError.message);
        setLoading(false);
        return;
      }
    } else {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, inviteCode }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        hapticError();
        setError(payload?.error ?? "Could not create the account.");
        setLoading(false);
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        hapticError();
        setError(signInError.message);
        setLoading(false);
        return;
      }
    }

    hapticSuccess();
    router.push(getSafeNextPath(new URLSearchParams(window.location.search).get("next")));
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-transparent px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center">
        <section className="glass-card w-full p-6 sm:p-8">
          <div>
            <div className="ledger-kicker">Personal capital ledger</div>
            <h2 className="font-display mt-3 text-3xl font-semibold tracking-[-0.04em] text-text-primary">
              {mode === "login" ? "Sign in" : "Create account"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-secondary">A clear record of what you invested, what the market moved, and where your capital stands.</p>
          </div>

          {error && (
            <div className="mt-6 rounded-[1.2rem] border border-accent-loss/20 bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">
              {error}
            </div>
          )}

          {message && (
            <div className="mt-6 rounded-[1.2rem] border border-accent-gain/20 bg-accent-gain-bg px-4 py-3 text-sm text-accent-gain">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <label className="mb-2 block text-[0.78rem] font-semibold uppercase tracking-[0.18em] text-text-muted" htmlFor="username">
                Username
              </label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
                autoComplete="username"
                autoCapitalize="none"
                placeholder="your username"
                className="w-full rounded-lg border border-border-default bg-bg-input px-4 py-3.5 text-sm text-text-primary transition placeholder:text-text-muted focus:border-accent-violet"
              />
            </div>

            <div>
              <label className="mb-2 block text-[0.78rem] font-semibold uppercase tracking-[0.18em] text-text-muted" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={6}
                placeholder="At least 6 characters"
                className="w-full rounded-lg border border-border-default bg-bg-input px-4 py-3.5 text-sm text-text-primary transition placeholder:text-text-muted focus:border-accent-violet"
              />
            </div>

            {mode === "signup" && (
              <div>
                <label className="mb-2 block text-[0.78rem] font-semibold uppercase tracking-[0.18em] text-text-muted" htmlFor="invite-code">
                  Invite code
                </label>
                <input
                  id="invite-code"
                  type="text"
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value)}
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  placeholder="Provided by the admin"
                  className="w-full rounded-lg border border-border-default bg-bg-input px-4 py-3.5 text-sm text-text-primary transition placeholder:text-text-muted focus:border-accent-violet"
                />
              </div>
            )}

            <button
              type="submit"
              onClick={tap}
              disabled={loading}
              className="w-full rounded-lg bg-accent-violet px-5 py-3.5 text-sm font-semibold text-white transition-[filter,transform] hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {loading ? (mode === "login" ? "Signing in" : "Creating account") : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>

          <div className="mt-6 border-t border-white/6 pt-5">
            <button
              type="button"
              onClick={() => {
                toggle();
                setMode((current) => (current === "login" ? "signup" : "login"));
                setError("");
                setMessage("");
              }}
              className="text-sm font-medium text-text-secondary transition hover:text-text-primary"
            >
              {mode === "login" ? "Need an account? Create one" : "Already have an account? Sign in"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
