"use client";

import type { RefreshFailure } from "@/lib/dashboard/refresh";

const ACRONYMS: Record<string, string> = {
  uae: "UAE", us: "US", etf: "ETF", etfs: "ETFs", fx: "FX", nse: "NSE", dfm: "DFM", amfi: "AMFI",
};

function formatRefreshSource(source: string) {
  const words = source.split("-").map((part) => ACRONYMS[part] ?? part);
  const text = words.join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function summarizeRefreshFailures(sources: string[]) {
  if (sources.length === 0) {
    return "";
  }

  if (sources.length === 1) {
    return formatRefreshSource(sources[0]);
  }

  if (sources.length === 2) {
    return `${formatRefreshSource(sources[0])} and ${formatRefreshSource(sources[1])}`;
  }

  return `${sources.length} sources`;
}

interface DashboardRefreshNoticesProps {
  refreshError: string | null;
  refreshFailures: RefreshFailure[];
}

export default function DashboardRefreshNotices({
  refreshError,
  refreshFailures,
}: DashboardRefreshNoticesProps) {
  const failedSources = refreshFailures.map((failure) => failure.source);
  const failureSummary = summarizeRefreshFailures(failedSources);

  return (
    <>
      {refreshError ? (
        <div className="rounded-2xl border border-accent-loss/30 bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">
          Couldn&rsquo;t refresh prices. {refreshError}
        </div>
      ) : null}

      {!refreshError && refreshFailures.length > 0 ? (
        <div className="rounded-2xl border border-accent-amber/30 bg-accent-amber/10 px-4 py-3 text-sm text-text-primary">
          {failureSummary} didn&rsquo;t update.
        </div>
      ) : null}
    </>
  );
}
