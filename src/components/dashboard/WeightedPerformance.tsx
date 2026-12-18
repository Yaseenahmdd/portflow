import { useMemo } from "react";
import { indexReturnsOnDates, type BenchmarkPoint } from "@/lib/benchmark-performance";
import { getWeightedReturns } from "@/lib/weighted-returns";
import type { Holding } from "@/lib/constants";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import type { PortfolioTransaction } from "@/lib/transactions";
import { performanceHistory, performanceRange } from "@/lib/performance-history";
import type { HistoryRange } from "@/lib/portfolio-analytics";
import { useDashboardStateContext } from "./DashboardStateProvider";

export function usePerformanceWindow(snapshots: PortfolioSnapshot[], range: HistoryRange) {
  const { performanceStart } = useDashboardStateContext();
  const history = useMemo(() => performanceHistory(snapshots, performanceStart),
    [snapshots, performanceStart]);
  const window = useMemo(() => performanceRange(history, range, performanceStart),
    [history, range, performanceStart]);
  return { ...window, history, performanceStart };
}

export function useWeightedPerformance(
  range: PortfolioSnapshot[],
  history: PortfolioSnapshot[],
  transactions: PortfolioTransaction[],
  rate: number,
  holdings: Holding[],
  prices: BenchmarkPoint[]
) {
  const period = useMemo(() => getWeightedReturns(range, transactions, rate, holdings),
    [range, transactions, rate, holdings]);
  const full = useMemo(() => getWeightedReturns(history, transactions, rate, holdings),
    [history, transactions, rate, holdings]);
  const index = useMemo(() => indexReturnsOnDates(prices, period.points.map(p => p.date)),
    [prices, period]);
  return { period, full, index };
}

function metric(label: string, value: number | null, detail: string, estimated = false, unit = "%") {
  const tone = !value ? "text-text-primary" : value > 0 ? "text-accent-gain" : "text-accent-loss";
  const formatted = value === null ? "—" : (value > 0 ? "+" : "") +
    value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + unit;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium leading-4 text-text-secondary" title={detail}>
        {label}<span className="sr-only"> ({detail})</span>
      </dt>
      <dd className={`mt-0.5 break-words font-mono text-sm font-semibold tabular-nums ${tone}`}>
        {estimated && value !== null && <span title="Estimated" aria-label="Estimated">≈</span>}
        {formatted}
      </dd>
    </div>
  );
}

export default function WeightedPerformance({
  data, label, benchmark,
}: {
  data: ReturnType<typeof useWeightedPerformance>;
  label: string;
  benchmark?: string;
}) {
  const { period, full, index } = data;
  const start = full.points[0]?.date;
  const since = start ? new Date(start + "T00:00:00").toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
  }) : null;
  const market = index.at(-1) ?? null;
  const spread = market !== null && period.twrPercent !== null ? period.twrPercent - market : null;
  const estimatedTwr = period.notes.length > 0;
  return (
    <div className="border-t border-border-subtle py-2.5">
      <dl className={`grid w-fit max-w-full grid-cols-2 gap-x-6 gap-y-2 sm:gap-x-8 ${benchmark ? "sm:grid-cols-4" : ""}`}>
        {metric("Portfolio TWR", period.twrPercent, label + " · time-weighted", estimatedTwr)}
        {metric("Annualised XIRR", full.xirrPercent, since ? "Since " + since : "Full history", full.notes.length > 0)}
        {benchmark && metric(benchmark, market, label + " · total return")}
        {benchmark && metric("TWR difference", spread, "Percentage points", estimatedTwr, " pp")}
      </dl>
    </div>
  );
}
