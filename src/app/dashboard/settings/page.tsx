"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { type Holding } from "@/lib/constants";
import ConnectAssistantCard from "@/components/dashboard/ConnectAssistantCard";
import PerformanceStartSetting from "@/components/dashboard/PerformanceStartSetting";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { replaceRemoteHoldings } from "@/lib/holdings-store";
import { rebuildMarketHistory } from "@/lib/dashboard/rebuild-history";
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
      setHistoryStatus(await rebuildMarketHistory({ userId, holdings, transactions, inrToAedRate }));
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

  const exportJson = () => {
    const data = localStorage.getItem(storageKey);
    if (!data) return;
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `portflow-holdings-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <PerformanceStartSetting />
      <ConnectAssistantCard />

      <Group title="Data">
        <RowButton label="Export holdings" detail="JSON" onClick={exportJson} />
        <RowButton
          label={exportingExcel ? "Exporting…" : "Export to Excel"}
          disabled={exportingExcel}
          onClick={() => { handleExportExcel(); }}
        />
        <RowButton label="Import holdings" detail="JSON" onClick={() => { handleImport(); }} />
        <RowButton
          label={rebuildingHistory ? "Loading market history…" : "Rebuild market history"}
          disabled={rebuildingHistory}
          onClick={() => { rebuildHistory(); }}
        />
      </Group>

      {historyStatus ? (
        <p className="-mt-4 rounded-2xl bg-accent-gain-bg px-4 py-3 text-sm text-accent-gain">{historyStatus}</p>
      ) : null}
      {dataError ? (
        <p className="-mt-4 rounded-2xl bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">{dataError}</p>
      ) : null}

      <Group footer="Deletes every holding on this account and device. Activity entries stay.">
        {resetConfirming ? (
          <div className="e-row">
            <span className="text-[16px] text-accent-loss">This cannot be undone.</span>
            <span className="flex gap-2">
              <button type="button" onClick={() => setResetConfirming(false)} className="e-button e-button-secondary min-h-9 px-3 text-[14px]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => { handleReset(); }}
                disabled={resetting}
                className="e-button min-h-9 bg-accent-loss px-3 text-[14px] text-white"
              >
                {resetting ? "Resetting…" : "Delete all"}
              </button>
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => { setDataError(null); setResetConfirming(true); }}
            className="app-press e-row w-full justify-center text-[16px] text-accent-loss"
          >
            Reset storage
          </button>
        )}
      </Group>

      <Group
        title="Service health"
        action={
          <button
            type="button"
            onClick={() => { runTests(); }}
            disabled={testing}
            className="text-[15px] font-medium text-accent disabled:opacity-50"
          >
            {testing ? "Checking…" : "Run checks"}
          </button>
        }
      >
        {apiStatuses.map((api) => (
          <div key={api.name} className="e-row items-start">
            <div className="min-w-0">
              <div className="text-[16px] text-text-primary">{api.name}</div>
              <p className="mt-0.5 text-[13px] leading-5 text-text-secondary">{api.description}</p>
              {api.keyRequired ? (
                <p className="mt-0.5 text-[12px] text-text-muted">
                  Key required
                  {api.envVar ? <> · <span className="font-[family-name:var(--font-code)]">{api.envVar}</span></> : null}
                </p>
              ) : null}
            </div>
            <span className="shrink-0 pt-0.5 text-right text-[15px] text-text-secondary">
              {testResults[api.name] || (api.status === "ok" ? "Ready" : "Not checked")}
            </span>
          </div>
        ))}
      </Group>
    </div>
  );
}

/** An iOS grouped list: a label above, rows in a card, an optional note below. */
function Group({
  title,
  action,
  footer,
  children,
}: {
  title?: string;
  action?: React.ReactNode;
  footer?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      {title || action ? (
        <div className="flex items-baseline justify-between px-4 pb-1.5">
          {title ? <h2 className="ledger-kicker">{title}</h2> : <span />}
          {action}
        </div>
      ) : null}
      <div className="e-card e-list overflow-hidden">{children}</div>
      {footer ? <p className="px-4 pt-1.5 text-[13px] leading-5 text-text-muted">{footer}</p> : null}
    </section>
  );
}

function RowButton({
  label,
  detail,
  onClick,
  disabled,
}: {
  label: string;
  detail?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="app-press e-row w-full text-left disabled:opacity-55">
      <span className="text-[16px] text-text-primary">{label}</span>
      <span className="flex items-center gap-1.5 text-[15px] text-text-secondary">
        {detail}
        <svg className="h-3.5 w-3.5 text-text-muted" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m7.5 4.5 5.5 5.5-5.5 5.5" />
        </svg>
      </span>
    </button>
  );
}
