"use client";

import type { AuthOAuthAuthorizationDetailsResponse } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { getAssistantForRedirect } from "@/lib/mcp/oauth";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

const UNTRUSTED_APP = "This app isn't one Portflow can connect to, so nothing was shared.";
const EXPIRED = "This connection request is missing or has expired. Start again from ChatGPT.";

interface PendingRequest {
  authorizationId: string;
  assistant: string;
  redirectHost: string;
}

export default function ConsentCard({ authorizationId }: { authorizationId: string | null }) {
  const canLoad = Boolean(authorizationId) && isSupabaseConfigured();
  const [request, setRequest] = useState<PendingRequest | null>(null);
  const [error, setError] = useState<string | null>(canLoad ? null : EXPIRED);
  const [deciding, setDeciding] = useState(false);

  useEffect(() => {
    if (!canLoad || !authorizationId) return;
    let cancelled = false;

    createClient()
      .auth.oauth.getAuthorizationDetails(authorizationId)
      .then(({ data, error: detailsError }: AuthOAuthAuthorizationDetailsResponse) => {
        if (cancelled) return;
        if (detailsError || !data) {
          setError(EXPIRED);
          return;
        }

        const redirect = "authorization_id" in data ? data.redirect_uri : data.redirect_url;
        const assistant = getAssistantForRedirect(redirect);
        if (!assistant) {
          setError(UNTRUSTED_APP);
          return;
        }

        if ("authorization_id" in data) {
          setRequest({
            authorizationId: data.authorization_id,
            assistant,
            redirectHost: new URL(redirect).hostname,
          });
        } else {
          // Already approved earlier, so there is nothing left to ask.
          window.location.assign(redirect);
        }
      })
      .catch(() => {
        if (!cancelled) setError(EXPIRED);
      });

    return () => {
      cancelled = true;
    };
  }, [authorizationId, canLoad]);

  const decide = async (approve: boolean) => {
    if (!request) return;
    setDeciding(true);
    setError(null);

    try {
      const { oauth } = createClient().auth;
      const options = { skipBrowserRedirect: true };
      const { data, error: decisionError } = approve
        ? await oauth.approveAuthorization(request.authorizationId, options)
        : await oauth.denyAuthorization(request.authorizationId, options);

      if (decisionError || !data) throw new Error(EXPIRED);
      if (!getAssistantForRedirect(data.redirect_url)) throw new Error(UNTRUSTED_APP);
      window.location.assign(data.redirect_url);
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : EXPIRED);
      setDeciding(false);
    }
  };

  return (
    <section className="glass-card w-full p-6 sm:p-8">
      <div className="ledger-kicker">Portflow connector</div>
      <h1 className="font-display mt-3 text-3xl font-semibold tracking-[-0.04em] text-text-primary">
        {request ? `Connect ${request.assistant}?` : error ? "Can't connect" : "Checking request"}
      </h1>

      {request ? (
        <>
          <p className="mt-3 text-sm leading-6 text-text-secondary">
            {request.assistant} will be able to read:
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-text-secondary">
            <li>Your holdings, cash and portfolio history</li>
            <li>Your transactions and dividends</li>
            <li>Earnings dates and results for your stocks</li>
          </ul>
          <p className="mt-4 text-sm leading-6 text-text-secondary">
            It can also add transactions and new holdings, and remove ones it added. It can&apos;t change your other records or place
            real trades. You can disconnect it at any time in Settings.
          </p>
          <p className="mt-4 text-xs text-text-muted">You&apos;ll return to {request.redirectHost}</p>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="mt-5 rounded-[1rem] border border-accent-loss/20 bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">
          {error}
        </p>
      ) : null}

      {request ? (
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => decide(false)}
            disabled={deciding}
            className="rounded-lg border border-border-default bg-bg-card px-4 py-3.5 text-sm font-semibold text-text-primary transition hover:bg-bg-elevated disabled:opacity-55"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => decide(true)}
            disabled={deciding}
            className="rounded-lg bg-accent-violet px-4 py-3.5 text-sm font-semibold text-white transition hover:brightness-105 disabled:opacity-55"
          >
            {deciding ? "Connecting" : "Allow"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
