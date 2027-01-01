"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import BrandMark from "@/components/shell/BrandMark";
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
      setError("Username must be 3-30 characters: letters, numbers, dot, dash or underscore.");
      setLoading(false);
      return;
    }

    const email = usernameToEmail(username);
    const supabase = createClient();

    if (mode === "login") {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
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
        setError(payload?.error ?? "Could not create the account.");
        setLoading(false);
        return;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(signInError.message);
        setLoading(false);
        return;
      }
    }

    router.push(getSafeNextPath(new URLSearchParams(window.location.search).get("next")));
    router.refresh();
  };

  const signingUp = mode === "signup";

  return (
    <div className="flex min-h-dvh items-center justify-center px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))]">
      <main className="w-full max-w-[380px]">
        <div className="flex flex-col items-center text-center">
          <BrandMark className="h-16 w-16 drop-shadow-[0_8px_20px_rgba(63,47,180,0.25)]" />
          <h1 className="mt-5 text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-text-primary">
            {signingUp ? "Create account" : "Portflow"}
          </h1>
        </div>

        {error ? (
          <p role="alert" className="mt-6 rounded-xl bg-accent-loss-bg px-4 py-3 text-[14px] text-accent-loss">{error}</p>
        ) : null}
        {message ? (
          <p role="status" className="mt-6 rounded-xl bg-accent-gain-bg px-4 py-3 text-[14px] text-accent-gain">{message}</p>
        ) : null}

        <form onSubmit={handleSubmit} className="e-card mt-7 space-y-4 p-[18px]">
          <div>
            <label className="e-label" htmlFor="username">Username</label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              autoComplete="username"
              autoCapitalize="none"
              className="e-field"
            />
          </div>

          <div>
            <label className="e-label" htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={6}
              autoComplete={signingUp ? "new-password" : "current-password"}
              placeholder={signingUp ? "At least 6 characters" : undefined}
              className="e-field"
            />
          </div>

          {signingUp ? (
            <div>
              <label className="e-label" htmlFor="invite-code">Invite code</label>
              <input
                id="invite-code"
                type="text"
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value)}
                required
                autoComplete="off"
                autoCapitalize="none"
                className="e-field"
              />
            </div>
          ) : null}

          <button type="submit" disabled={loading} className="e-button e-button-primary w-full">
            {loading ? (signingUp ? "Creating account…" : "Signing in…") : signingUp ? "Create account" : "Sign in"}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode((current) => (current === "login" ? "signup" : "login"));
            setError("");
            setMessage("");
          }}
          className="app-press mx-auto mt-5 block text-[15px] text-accent"
        >
          {signingUp ? "I have an account" : "Create an account"}
        </button>
      </main>
    </div>
  );
}
