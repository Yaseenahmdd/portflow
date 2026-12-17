"use client";

import type { OAuthGrant } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { tap } from "@/lib/haptics";
import { MCP_PATH } from "@/lib/mcp/oauth";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

interface ConnectedApp {
  id: string;
  name: string;
  connectedAt: string;
}

async function loadConnectedApps(): Promise<ConnectedApp[]> {
  const { data, error } = await createClient().auth.oauth.listGrants();
  if (error) throw error;
  return (data ?? []).map((grant: OAuthGrant) => ({
    id: grant.client.id,
    name: grant.client.name,
    connectedAt: grant.granted_at,
  }));
}

export default function ConnectAssistantCard() {
  const configured = isSupabaseConfigured();
  const [apps, setApps] = useState<ConnectedApp[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      loadConnectedApps().then(
        (next) => {
          setApps(next);
          setLoadFailed(false);
        },
        () => setLoadFailed(true)
      ),
    []
  );

  useEffect(() => {
    if (configured) void refresh();
  }, [configured, refresh]);

  const copyAddress = async () => {
    tap();
    const address = `${window.location.origin}${MCP_PATH}`;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setError(null);
    } catch {
      setError(`Copy this address: ${address}`);
    }
  };

  const disconnect = async (app: ConnectedApp) => {
    tap();
    setDisconnecting(app.id);
    setError(null);
    const { error: revokeError } = await createClient().auth.oauth.revokeGrant({ clientId: app.id });
    if (revokeError) setError(`Could not disconnect ${app.name}. Try again.`);
    else await refresh();
    setDisconnecting(null);
  };

  return (
    <section className="glass-card p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-text-primary">Connect ChatGPT</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-text-secondary">
            {configured
              ? "Ask ChatGPT about your portfolio without exporting it. In ChatGPT on the web, open Plugins, choose Add custom MCP server, then paste this address and sign in. It can read your portfolio, add transactions and new holdings, and undo what it added."
              : "Available once Portflow is connected to Supabase."}
          </p>
        </div>
        {configured ? (
          <button
            type="button"
            onClick={copyAddress}
            className="shrink-0 rounded-full bg-accent-violet px-5 py-3 text-sm font-semibold text-white transition hover:brightness-105"
          >
            {copied ? "Copied" : "Copy address"}
          </button>
        ) : null}
      </div>

      {apps.length ? (
        <ul className="mt-5 divide-y divide-border-default/60 rounded-[1.2rem] border border-border-default bg-bg-elevated px-4">
          {apps.map((app) => (
            <li key={app.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-text-primary">{app.name}</div>
                <div className="text-xs text-text-muted">
                  Connected{" "}
                  {new Date(app.connectedAt).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => disconnect(app)}
                disabled={disconnecting !== null}
                className="rounded-full border border-accent-loss/20 bg-accent-loss-bg px-4 py-2 text-xs font-semibold text-accent-loss transition hover:brightness-105 disabled:opacity-55"
              >
                {disconnecting === app.id ? "Disconnecting" : "Disconnect"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {loadFailed ? (
        <p className="mt-4 text-sm text-text-muted">
          Connected apps could not be loaded. Check that the OAuth server is turned on in Supabase.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-sm text-accent-loss">
          {error}
        </p>
      ) : null}
    </section>
  );
}
