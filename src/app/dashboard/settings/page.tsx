"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { type Holding } from "@/lib/constants";
import { tap, success as hapticSuccess, destructive as hapticDestructive, medium } from "@/lib/haptics";
import { DEFAULT_INR_TO_AED_RATE } from "@/lib/dashboard/persistence";
import ConnectAssistantCard from "@/components/dashboard/ConnectAssistantCard";
import PerformanceStartSetting from "@/components/dashboard/PerformanceStartSetting";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { replaceRemoteHoldings } from "@/lib/holdings-store";
import { replacePortfolioSnapshots, type PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { downloadPositionsWorkbook } from "@/lib/positions-export";
import { createClient } from "@/lib/supabase/client";

const REQUIRED_HOLDING_FIELDS: (keyof Holding)[] = [
  "id", "assetName", "ticker", "assetClass", "geography",
  "currency", "quantity", "avgBuyPrice", "currentPrice", "priceSource",
];

function validateHoldings(data: unknown): data is Holding[] {
  if (!Array.isArray(data)) return false;
  return data.every(
    (item) =>
      item !== null &&
      typeof item === "object" &&
      REQUIRED_HOLDING_FIELDS.every((field) => field in item)
  );
}

interface ApiStatus {
  name: string;
  description: string;
  status: "ok" | "missing" | "unknown";
  keyRequired: boolean;
  envVar?: string;
}

interface HistoryApiResponse {
  success: boolean;
  error?: string;
  data?: {
    snapshots: PortfolioSnapshot[];
    unavailableAssets: string[];
    usedFallbackFx: boolean;
    dividendsIncluded: false;
  };
}

const apiStatuses: ApiStatus[] = [
  { name: "AMFI / MFAPI.in", description: "Indian mutual fund NAV data with automatic fallback", status: "ok", keyRequired: false },
  { name: "CoinGecko", description: "Cryptocurrency prices", status: "ok", keyRequired: false },
  { name: "Frankfurter", description: "Currency exchange rates", status: "ok", keyRequired: false },
  { name: "Yahoo Finance (India)", description: "Indian stocks and ETFs on NSE", status: "ok", keyRequired: false },
  { name: "Yahoo Finance (US ETFs)", description: "US stocks and ETFs", status: "ok", keyRequired: false },
  { name: "DFM", description: "Delayed UAE stock quotes", status: "ok", keyRequired: false },
];

export default function SettingsPage() {
  const router = useRouter();
  const { userId, holdings, computedHoldings, transactions, inrToAedRate, setHoldings } = useDashboardStateContext();
  const [testResults, setTestResults] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState(false);
  const [rebuildingHistory, setRebuildingHistory] = useState(false);
  const [historyStatus, setHistoryStatus] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetConfirming, setResetConfirming] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);


  const storageKey = `portflow-holdings-${userId}`;

  const testEndpoint = async (path: string) => {
    try {
      const response = await fetch(path);
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        return "Unexpected response";
      }

      const data = await response.json();
      return data.success ? "Healthy" : data.error || "Error";
    } catch {
      return "Connection failed";
    }
  };

  const runTests = async () => {
    setTesting(true);

    const endpoints = [
      { name: "AMFI / MFAPI.in", path: "/api/prices/indian-mf" },
      { name: "Yahoo Finance (India)", path: "/api/prices/indian-stocks" },
      { name: "Yahoo Finance (US ETFs)", path: "/api/prices/us-etfs" },
      { name: "CoinGecko", path: "/api/prices/crypto" },
      { name: "Frankfurter", path: "/api/prices/currency" },
      { name: "DFM", path: "/api/prices/uae-stocks" },
    ];

    setTestResults(Object.fromEntries(endpoints.map((e) => [e.name, "Checking"])));

    const settled = await Promise.all(
      endpoints.map(async (endpoint) => [endpoint.name, await testEndpoint(endpoint.path)] as const)
    );

    setTestResults(Object.fromEntries(settled));
    setTesting(false);
  };

  const rebuildHistory = async () => {
    setRebuildingHistory(true);
    setDataError(null);
    setHistoryStatus(null);

    try {
      const { normalized } = normalizeHoldings(holdings);
      const fallbackInrToAedRate =
        Number.isFinite(inrToAedRate) && inrToAedRate > 0
          ? inrToAedRate
          : DEFAULT_INR_TO_AED_RATE;

      const response = await fetch("/api/prices/history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holdings: normalized,
          transactions,
          fallbackInrToAedRate,
        }),
      });
      const payload = (await response.json()) as HistoryApiResponse;

      if (!response.ok || !payload.success || !payload.data?.snapshots.length) {
        throw new Error(payload.error || "No historical prices were returned");
      }

      const rebuiltSnapshots = payload.data.snapshots;
      await replacePortfolioSnapshots(userId, rebuiltSnapshots);
      window.dispatchEvent(
        new CustomEvent("portflow:snapshots-rebuilt", {
          detail: { snapshots: rebuiltSnapshots },
        })
      );

      const fallbackNotes = [
        payload.data.unavailableAssets.length
          ? `Transaction-price fallback used for ${payload.data.unavailableAssets.join(", ")}.`
          : "",
        payload.data.usedFallbackFx ? "Current INR/AED rate used where historical FX was unavailable." : "",
      ].filter(Boolean);

      setHistoryStatus(
        `Rebuilt ${rebuiltSnapshots.length} daily portfolio values. Dividends excluded.${
          fallbackNotes.length ? ` ${fallbackNotes.join(" ")}` : ""
        }`
      );
      hapticSuccess();
      router.refresh();
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Failed to rebuild history");
    } finally {
      setRebuildingHistory(false);
    }
  };

  const handleImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;

      setDataError(null);
      const text = await file.text();

      try {
        const parsed = JSON.parse(text);
        if (!validateHoldings(parsed)) {
          setDataError("Invalid holdings file: each entry must include id, assetName, ticker, assetClass, geography, currency, quantity, avgBuyPrice, currentPrice, and priceSource");
          return;
        }

        const { normalized } = normalizeHoldings(parsed);
        const supabase = createClient();
        await replaceRemoteHoldings(supabase, userId, normalized);
        localStorage.setItem(storageKey, JSON.stringify(normalized));
        setHoldings(normalized);
      } catch (error) {
        setDataError(
          error instanceof SyntaxError
            ? "Invalid JSON file"
            : error instanceof Error
              ? error.message
              : "Failed to import holdings"
        );
      }
    };
    input.click();
  };

  const handleExportExcel = async () => {
    if (!computedHoldings.length) {
      setDataError("No holdings to export");
      return;
    }

    setExportingExcel(true);
    setDataError(null);

    try {
      await downloadPositionsWorkbook(computedHoldings, inrToAedRate);
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Failed to export holdings");
    } finally {
      setExportingExcel(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    setDataError(null);

    try {
      const supabase = createClient();
      await replaceRemoteHoldings(supabase, userId, []);
      localStorage.removeItem(storageKey);
      setHoldings([]);
      setResetConfirming(false);
    } catch (error) {
      setDataError(error instanceof Error ? error.message : "Failed to reset holdings");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="glass-card p-6 sm:p-7">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.04em] text-text-primary">Settings</h1>
      </section>

      <PerformanceStartSetting />
      <ConnectAssistantCard />

      <section className="glass-card overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-border-default px-6 py-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-text-primary">Service health</h2>
          </div>
          <button
            onClick={() => { tap(); runTests(); }}
            disabled={testing}
            className="rounded-full bg-accent-violet px-5 py-3 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {testing ? "Running checks" : "Run API checks"}
          </button>
        </div>

        <div className="divide-y divide-border-default/60">
          {apiStatuses.map((api) => (
            <div key={api.name} className="grid gap-4 px-6 py-5 md:grid-cols-[minmax(0,1fr)_220px] md:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-text-primary">{api.name}</h3>
                  <StatusPill>{api.keyRequired ? "Key required" : "Keyless"}</StatusPill>
                </div>
                <p className="mt-2 text-sm leading-6 text-text-secondary">{api.description}</p>
                {api.envVar && <p className="mt-2 text-xs font-mono text-text-muted">{api.envVar}</p>}
              </div>
              <div className="rounded-[1.2rem] border border-border-default bg-bg-elevated px-4 py-3 text-sm text-text-secondary">
                {testResults[api.name] || (api.status === "ok" ? "Ready" : "Not checked")}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="glass-card p-6">
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-text-primary">Data management</h2>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <ActionButton
              label="Export holdings"
              onClick={() => {
                const data = localStorage.getItem(storageKey);
                if (!data) return;

                const blob = new Blob([data], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = `portflow-holdings-${new Date().toISOString().slice(0, 10)}.json`;
                anchor.click();
                URL.revokeObjectURL(url);
              }}
            />

            <ActionButton
              label={exportingExcel ? "Exporting…" : "Export to Excel"}
              disabled={exportingExcel}
              onClick={() => { tap(); handleExportExcel(); }}
            />

            <ActionButton label="Import holdings" onClick={() => { tap(); handleImport(); }} />

            {resetConfirming ? (
              <div className="flex flex-col gap-2 rounded-[1.2rem] border border-accent-loss/20 bg-accent-loss-bg p-4">
                <p className="text-xs font-medium text-accent-loss">This cannot be undone.</p>
                <div className="flex gap-2">
                  <button
                    onClick={() => { hapticDestructive(); handleReset(); }}
                    disabled={resetting}
                    className="rounded-full bg-accent-loss px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-105 disabled:opacity-55"
                  >
                    {resetting ? "Resetting…" : "Confirm"}
                  </button>
                  <button
                    onClick={() => setResetConfirming(false)}
                    className="rounded-full border border-border-default bg-bg-card px-3 py-1.5 text-xs font-semibold text-text-primary transition hover:bg-bg-elevated"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <ActionButton
                label="Reset storage"
                destructive
                onClick={() => { medium(); setDataError(null); setResetConfirming(true); }}
              />
            )}
          </div>

          {dataError && (
            <p className="mt-3 rounded-[1rem] border border-accent-loss/20 bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">
              {dataError}
            </p>
          )}

          <div className="mt-5 rounded-[1.2rem] border border-border-default bg-bg-elevated p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-text-primary">Historical snapshots</h3>
                <p className="mt-1 text-sm leading-6 text-text-secondary">
                  Rebuild the graph from Activity, historical closing prices and NAVs, and daily INR/AED rates. Dividends are excluded.
                </p>
              </div>
              <button
                onClick={() => { tap(); rebuildHistory(); }}
                disabled={rebuildingHistory}
                className="rounded-full border border-border-default bg-bg-card px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:bg-bg-card-hover disabled:cursor-not-allowed disabled:opacity-55"
              >
                {rebuildingHistory ? "Loading market history" : "Rebuild market history"}
              </button>
            </div>
            {historyStatus ? (
              <p className="mt-3 rounded-[1rem] border border-accent-gain/20 bg-accent-gain-bg px-4 py-3 text-sm text-accent-gain">
                {historyStatus}
              </p>
            ) : null}
          </div>
        </div>

        <div className="glass-card p-6">
          <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-text-primary">Setup</h2>
          <div className="mt-5 space-y-5 text-sm leading-6 text-slate-600">
            <SetupStep
              title="Supabase"
              body="Add the project URL and anon key to .env.local, then run the holdings migration."
            />
            <SetupStep
              title="Deploy"
              body="Mirror the same environment variables in Vercel."
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function StatusPill({ children }: { children: string }) {
  return (
    <span className="rounded-full border border-border-default bg-bg-card px-2.5 py-1 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-text-secondary">
      {children}
    </span>
  );
}

function ActionButton({
  label,
  onClick,
  destructive,
  disabled,
}: {
  label: string;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-[1.2rem] border px-4 py-4 text-left text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-55 ${
        destructive
          ? "border-accent-loss/20 bg-accent-loss-bg text-accent-loss hover:brightness-105"
          : "border-border-default bg-bg-card text-text-primary hover:bg-bg-elevated"
      }`}
    >
      {label}
    </button>
  );
}

function SetupStep({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <h3 className="font-semibold text-text-primary">{title}</h3>
      <p className="mt-1 text-text-secondary">{body}</p>
    </div>
  );
}
