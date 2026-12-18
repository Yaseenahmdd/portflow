"use client";

import { useMemo, useState, type CSSProperties } from "react";
import WeightedPerformance, { usePerformanceWindow, useWeightedPerformance } from "./WeightedPerformance";
import { useBenchmarkHistory } from "@/hooks/useBenchmarkHistory";
import { getBenchmarkReturnSeries, getBenchmarkStartDate } from "@/lib/benchmark-return-series";
import { BENCHMARKS, getBenchmarkName, type BenchmarkId } from "@/lib/benchmarks";
import type { ComputedHolding } from "@/lib/constants";
import { tap } from "@/lib/haptics";
import {
  getBestAndWorstMarketMoves,
  getContributionAdjustedPerformance,
  getPortfolioActivity,
  HISTORY_RANGES,
  type HistoryRange,
  type PortfolioActivityPoint,
} from "@/lib/portfolio-analytics";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTotalReturnSeries } from "@/lib/total-return-series";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import type { PortfolioTransaction } from "@/lib/transactions";
import { formatMoney, formatOrMask } from "@/lib/utils";
import { useDisplayCurrency, type DisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";

interface DashboardHistoryContentProps {
  holdings: ComputedHolding[];
  snapshots: PortfolioSnapshot[];
  transactions: PortfolioTransaction[];
  inrToAedRate: number;
  isAmountsVisible: boolean;
}

function formatSignedMoney(value: number, currency: DisplayCurrency, isVisible: boolean) {
  if (!isVisible) {
    const sign = value > 0 ? "+" : value < 0 ? "-" : "";
    return `${sign}${formatOrMask(Math.abs(value), currency, false)}`;
  }

  const formatted = formatMoney(Math.abs(value), currency);
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

function formatSignedPercent(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function formatDate(snapshotDate: string) {
  return new Date(`${snapshotDate}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function valueTone(value: number | null) {
  if (value === null || value === 0) return "text-text-primary";
  return value > 0 ? "text-accent-gain" : "text-accent-loss";
}

function PeriodSelector({
  selectedRange,
  onChange,
}: {
  selectedRange: HistoryRange;
  onChange: (range: HistoryRange) => void;
}) {
  return (
    <div
      className="flex w-full items-center gap-1 sm:w-auto"
      role="group"
      aria-label="Select history period"
    >
      {HISTORY_RANGES.map((range) => {
        const active = selectedRange === range.label;

        return (
          <button
            key={range.label}
            type="button"
            onClick={() => {
              tap();
              onChange(range.label);
            }}
            aria-pressed={active}
            title={range.name}
            className={`relative h-11 min-w-0 flex-1 px-1 text-[13px] font-medium transition sm:w-10 sm:flex-none ${
              active
                ? "text-text-primary after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-3 after:-translate-x-1/2 after:rounded-full after:bg-accent-violet"
                : "text-text-muted hover:text-text-primary"
            }`}
          >
            {range.label === "ALL" ? "All" : range.label}
          </button>
        );
      })}
    </div>
  );
}

function BreakdownValue({
  label,
  value,
  detail,
  tone = "text-text-primary",
  className = "",
  hideDetailOnMobile = false,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: string;
  className?: string;
  hideDetailOnMobile?: boolean;
}) {
  return (
    <div className={`min-w-0 bg-bg-card px-4 py-3 sm:px-5 sm:py-4 ${className}`}>
      <div className="text-[13px] font-medium text-text-muted">
        {label}
      </div>
      <div className={`mt-1.5 truncate font-mono text-base font-semibold sm:text-lg ${tone}`}>{value}</div>
      {detail ? <div className={`mt-1 text-[11px] sm:text-xs ${hideDetailOnMobile ? "hidden sm:block" : ""} ${tone}`}>{detail}</div> : null}
    </div>
  );
}

export default function DashboardHistoryContent({
  holdings,
  snapshots,
  transactions,
  inrToAedRate,
  isAmountsVisible,
}: DashboardHistoryContentProps) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const formatAed = (value: number) =>
    formatOrMask(convertAed(value), displayCurrency, isAmountsVisible);
  const formatSignedAed = (value: number) =>
    formatSignedMoney(convertAed(value), displayCurrency, isAmountsVisible);
  const [selectedRange, setSelectedRange] = useState<HistoryRange>("1M");
  const [activityBreakdownOpen, setActivityBreakdownOpen] = useState(false);
  const [mobileActivityLimit, setMobileActivityLimit] = useState(10);
  const [benchmark, setBenchmark] = useState<BenchmarkId>("sp500");
  const { history, performanceStart, filteredSnapshots, includeOpeningGain, activityStart, periodLabel } =
    usePerformanceWindow(snapshots, selectedRange);
  const benchmarkStart = useMemo(
    () => performanceStart ? history[0]?.snapshotDate : getBenchmarkStartDate(history, transactions),
    [history, performanceStart, transactions]
  );
  const benchmarkHistory = useBenchmarkHistory(
    benchmark,
    benchmarkStart,
    snapshots[snapshots.length - 1]?.snapshotDate
  );

  const weighted = useWeightedPerformance(
    filteredSnapshots, history, transactions, inrToAedRate, holdings, benchmarkHistory.points
  );
  const performance = useMemo(
    () => getContributionAdjustedPerformance(filteredSnapshots, includeOpeningGain),
    [filteredSnapshots, includeOpeningGain]
  );
  const activity = useMemo(
    () => getPortfolioActivity(filteredSnapshots),
    [filteredSnapshots]
  );
  const reversedActivity = useMemo(() => [...activity].reverse(), [activity]);
  const marketMoves = useMemo(
    () => getBestAndWorstMarketMoves(activity),
    [activity]
  );
  const contributors = useMemo(() => {
    const positive = holdings
      .filter((holding) => holding.gainLossAed > 0)
      .sort((a, b) => b.gainLossAed - a.gainLossAed)
      .slice(0, 3);
    const negative = holdings
      .filter((holding) => holding.gainLossAed < 0)
      .sort((a, b) => a.gainLossAed - b.gainLossAed)
      .slice(0, 3);

    return { positive, negative };
  }, [holdings]);

  const firstSnapshot = filteredSnapshots[0] ?? null;
  const latestSnapshot = filteredSnapshots[filteredSnapshots.length - 1] ?? null;
  const transactionPerformance = useMemo(
    () =>
      getTransactionPerformance(transactions, {
        startDate: activityStart,
        endDate: latestSnapshot?.snapshotDate,
        inrToAedRate,
      }),
    [activityStart, inrToAedRate, latestSnapshot?.snapshotDate, transactions]
  );
  const activityAdjustedReturn =
    (performance.adjustedChangeAed || 0) +
    transactionPerformance.realizedGainAed +
    transactionPerformance.dividendIncomeAed -
    transactionPerformance.standaloneFeesAed;
  const activityReturnBase =
    (latestSnapshot?.totalInvestedAed || 0) + transactionPerformance.soldCostBasisAed;
  const activityReturnPercent = activityReturnBase > 0
    ? (activityAdjustedReturn / activityReturnBase) * 100
    : null;
  const comparison = useMemo(() => {
    const options = { inrToAedRate, includeOpeningGain };
    const benchmarkSeries = getBenchmarkReturnSeries(
      filteredSnapshots,
      transactions,
      benchmarkHistory.points,
      options
    );
    const own = getTotalReturnSeries(filteredSnapshots, transactions, options).at(-1);
    const index = benchmarkSeries?.points.at(-1);
    if (
      (filteredSnapshots.length < 2 && !includeOpeningGain) ||
      own?.gainAed == null ||
      own.returnPercent === null ||
      index?.gainAed == null ||
      index.returnPercent === null
    ) {
      return null;
    }
    return {
      ownAed: own.gainAed,
      ownPercent: own.returnPercent,
      indexAed: index.gainAed,
      indexPercent: index.returnPercent,
      differenceAed: own.gainAed - index.gainAed,
    };
  }, [benchmarkHistory.points, filteredSnapshots, inrToAedRate, includeOpeningGain, transactions]);
  const dateSpan =
    firstSnapshot && latestSnapshot
      ? firstSnapshot.snapshotDate === latestSnapshot.snapshotDate
        ? formatDate(firstSnapshot.snapshotDate)
        : `${formatDate(firstSnapshot.snapshotDate)} – ${formatDate(latestSnapshot.snapshotDate)}`
      : "No history yet";
  const marketTone = valueTone(performance.adjustedChangeAed);
  const historyFlowPosition = latestSnapshot?.totalValueAed
    ? Math.min(92, Math.max(8, (latestSnapshot.totalInvestedAed / Math.max(latestSnapshot.totalValueAed, latestSnapshot.totalInvestedAed)) * 100))
    : 12;
  const historyFlowStyle = { "--flow-progress": `${historyFlowPosition}%` } as CSSProperties;

  return (
    <div className="space-y-4 sm:space-y-5">
      <header>
        <div>
          <div className="ledger-kicker">Portfolio record</div>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-[-0.04em] text-text-primary">
            History
          </h1>
          <div className="mt-1 text-xs text-text-muted">{dateSpan}</div>
        </div>
      </header>

      <section className="dashboard-card overflow-visible rounded-xl border border-border-default bg-bg-card sm:overflow-hidden">
        <div className="sticky top-0 z-20 flex flex-col gap-2 rounded-t-xl border-b border-border-default bg-bg-card px-3 py-2 sm:static sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3">
          <h2 className="hidden font-display text-base font-semibold tracking-[-0.03em] text-text-primary sm:block">
            Period Breakdown
          </h2>
          <div className="max-w-full overflow-x-auto">
            <PeriodSelector
              selectedRange={selectedRange}
              onChange={(range) => {
                setSelectedRange(range);
                setMobileActivityLimit(10);
              }}
            />
          </div>
        </div>
        {/* On phones the returns sit in one row, or two columns where that would not fit. */}
        <div className="px-4 max-sm:[&>div]:border-t-0 max-sm:[&_dl]:w-full max-sm:[&_dl]:gap-x-8 min-[350px]:max-sm:[&_dl]:flex min-[350px]:max-sm:[&_dl]:justify-between min-[350px]:max-sm:[&_dl]:gap-x-2 sm:px-5">
          <WeightedPerformance data={weighted} label={periodLabel}
            benchmark={getBenchmarkName(benchmark)} />
        </div>
        <div className="grid grid-cols-2 gap-px border-border-default bg-border-subtle max-sm:overflow-hidden max-sm:rounded-b-xl max-sm:border-t sm:gap-0 sm:bg-transparent sm:divide-x sm:divide-border-default xl:grid-cols-4">
          <BreakdownValue
            label="Opening value"
            value={
              firstSnapshot
                ? formatAed(firstSnapshot.totalValueAed)
                : "—"
            }
          />
          <BreakdownValue
            label="Net invested"
            value={
              performance.adjustedChangeAed !== null
                ? formatSignedAed(performance.estimatedContributionsAed)
                : "—"
            }
          />
          <BreakdownValue
            label="Market gain / loss"
            value={
              performance.adjustedChangeAed !== null
                ? formatSignedAed(performance.adjustedChangeAed)
                : "—"
            }
            detail={
              performance.returnPercent !== null
                ? formatSignedPercent(performance.returnPercent)
                : "Not enough history"
            }
            tone={marketTone}
          />
          <BreakdownValue
            label="Closing value"
            value={
              latestSnapshot
                ? formatAed(latestSnapshot.totalValueAed)
                : "—"
            }
          />
        </div>
        <div className="hidden border-t border-border-subtle px-5 py-4 sm:block">
          <div className="flow-rail" style={historyFlowStyle} />
          <div className="mt-2 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.1em] text-text-muted">
            <span>Opening capital</span>
            <span>Capital flows + market movement</span>
            <span>Closing value</span>
          </div>
        </div>
      </section>

      <section className="dashboard-card overflow-hidden rounded-xl border border-border-default bg-bg-card">
        <div className="flex items-center justify-between gap-4 border-b border-border-default px-4 py-3 sm:block sm:px-5">
          <div>
            <h2 className="font-display text-base font-semibold tracking-[-0.03em] text-text-primary">
              Activity-adjusted Performance
            </h2>
            <p className="mt-1 hidden text-xs text-text-muted sm:block">
              Includes recorded sales, dividends, fees, deposits, and withdrawals in this period.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              tap();
              setActivityBreakdownOpen((current) => !current);
            }}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 text-xs font-semibold text-text-secondary sm:hidden"
            aria-expanded={activityBreakdownOpen}
          >
            {activityBreakdownOpen ? "Less" : "Details"}
            <svg className={`h-3.5 w-3.5 transition-transform ${activityBreakdownOpen ? "rotate-180" : ""}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" d="M5.22 7.22a.75.75 0 011.06 0L10 10.94l3.72-3.72a.75.75 0 111.06 1.06l-4.25 4.25a.75.75 0 01-1.06 0L5.22 8.28a.75.75 0 010-1.06z" clipRule="evenodd" />
            </svg>
          </button>
        </div>
        <div className="grid grid-cols-2 gap-px bg-border-subtle sm:gap-0 sm:bg-transparent sm:divide-x sm:divide-border-default xl:grid-cols-5">
          <BreakdownValue
            label="Overall"
            value={formatSignedAed(activityAdjustedReturn)}
            detail={activityReturnPercent === null ? "No invested capital" : formatSignedPercent(activityReturnPercent)}
            tone={valueTone(activityAdjustedReturn)}
            className="col-span-2 sm:col-span-1"
          />
          <div className={activityBreakdownOpen ? "contents" : "hidden sm:contents"}>
            <BreakdownValue
              label="Realized P/L"
              value={formatSignedAed(transactionPerformance.realizedGainAed)}
              detail="Closed trades"
              tone={valueTone(transactionPerformance.realizedGainAed)}
            />
            <BreakdownValue
              label="Dividends"
              value={formatSignedAed(transactionPerformance.dividendIncomeAed)}
              detail={`${transactionPerformance.incomeSources.reduce((sum, source) => sum + source.count, 0)} payment${transactionPerformance.incomeSources.reduce((sum, source) => sum + source.count, 0) === 1 ? "" : "s"}`}
              tone={valueTone(transactionPerformance.dividendIncomeAed)}
            />
            <BreakdownValue
              label="Fees"
              value={
                transactionPerformance.totalFeesAed
                  ? `-${formatAed(transactionPerformance.totalFeesAed)}`
                  : formatAed(0)
              }
              detail="Trade and account fees"
              tone={transactionPerformance.totalFeesAed ? "text-accent-loss" : "text-text-primary"}
            />
            <BreakdownValue
              label="Net cash flow"
              value={
                transactionPerformance.depositsAed || transactionPerformance.withdrawalsAed
                  ? formatSignedAed(transactionPerformance.netCashFlowAed)
                  : "—"
              }
              detail={
                transactionPerformance.depositsAed || transactionPerformance.withdrawalsAed
                  ? "Deposits less withdrawals"
                  : "No cash entries"
              }
            />
          </div>
        </div>

        {transactionPerformance.incomeSources.length ? (
          <div className={`${activityBreakdownOpen ? "block" : "hidden sm:block"} border-t border-border-default px-4 py-4 sm:px-5`}>
            <div className="text-xs font-medium text-text-muted">Dividend income by asset</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {transactionPerformance.incomeSources.map((source) => (
                <div key={source.key} className="flex items-center justify-between gap-3 rounded-xl bg-bg-elevated px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-text-primary">{source.name}</div>
                    <div className="mt-0.5 text-[11px] text-text-muted">
                      {source.count} payment{source.count === 1 ? "" : "s"}
                    </div>
                  </div>
                  <div className="shrink-0 font-mono text-sm font-semibold text-accent-gain">
                    {formatSignedAed(source.amountAed)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {transactionPerformance.issues.length ? (
          <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 sm:px-5">
            {transactionPerformance.issues.length} Activity entr{transactionPerformance.issues.length === 1 ? "y needs" : "ies need"} review before all realized gains can be calculated.
          </div>
        ) : null}
      </section>

      <section className="dashboard-card overflow-hidden rounded-xl border border-border-default bg-bg-card">
        <div className="flex flex-col gap-3 border-b border-border-default px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
          <h2 className="font-display text-base font-semibold tracking-[-0.03em] text-text-primary">
            If you&apos;d bought the {getBenchmarkName(benchmark)}
          </h2>
          <p className="mt-1 text-xs text-text-muted">
            {comparison
              ? "Same amounts, same dates, dividends included."
              : benchmarkHistory.loading
                ? "Loading market comparison…"
                : benchmarkHistory.error || "Not enough history for this period."}
          </p>
          </div>
          <div className="flex shrink-0 rounded-lg border border-border-subtle bg-bg-elevated p-0.5" role="group" aria-label="Select benchmark">
            {BENCHMARKS.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                aria-pressed={benchmark === id}
                onClick={() => {
                  tap();
                  setBenchmark(id);
                }}
                className={`min-h-9 flex-1 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors ${
                  benchmark === id
                    ? "bg-bg-card text-text-primary ring-1 ring-border-default"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="divide-y divide-border-subtle sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:divide-border-default">
          {[
            { label: "Your return", value: comparison?.ownAed, percent: comparison?.ownPercent },
            { label: `${getBenchmarkName(benchmark)} return`, value: comparison?.indexAed, percent: comparison?.indexPercent },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3 px-4 py-3 sm:block sm:px-5 sm:py-4">
              <div className="text-[13px] font-medium text-text-muted">{row.label}</div>
              <div className={`text-right font-mono tabular-nums sm:mt-1.5 sm:text-left ${valueTone(row.value ?? null)}`}>
                <div className="text-base font-semibold sm:text-lg">
                  {row.value === undefined ? "—" : formatSignedAed(row.value)}
                </div>
                {row.percent === undefined ? null : <div className="text-xs">{formatSignedPercent(row.percent)}</div>}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:block sm:px-5 sm:py-4">
            <div className="text-[13px] font-medium text-text-muted">
              {comparison && comparison.differenceAed < 0 ? "Behind by" : "Ahead by"}
            </div>
            <div className={`text-right font-mono text-base font-semibold tabular-nums sm:mt-1.5 sm:text-left sm:text-lg ${valueTone(comparison?.differenceAed ?? null)}`}>
              {comparison ? formatAed(Math.abs(comparison.differenceAed)) : "—"}
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <section className="dashboard-card rounded-xl border border-border-default bg-bg-card p-5">
          <h2 className="font-display text-base font-semibold tracking-[-0.03em] text-text-primary">
            Market Movement
          </h2>
          <div className="mt-3 divide-y divide-border-default">
            <MarketMoveRow label="Best day" move={marketMoves.best} isAmountsVisible={isAmountsVisible} />
            <MarketMoveRow label="Worst day" move={marketMoves.worst} isAmountsVisible={isAmountsVisible} />
          </div>
        </section>

        <section className="dashboard-card rounded-xl border border-border-default bg-bg-card p-5">
          <h2 className="font-display text-base font-semibold tracking-[-0.03em] text-text-primary">
            Current Contributors
          </h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-border-default">
            <ContributorList
              label="Top contributors"
              holdings={contributors.positive}
              isAmountsVisible={isAmountsVisible}
              className="sm:pr-5"
            />
            <ContributorList
              label="Largest drags"
              holdings={contributors.negative}
              isAmountsVisible={isAmountsVisible}
              className="sm:pl-5"
            />
          </div>
        </section>
      </div>

      <section className="dashboard-card overflow-hidden rounded-xl border border-border-default bg-bg-card">
        <div className="border-b border-border-default px-5 py-4">
          <h2 className="font-display text-base font-semibold tracking-[-0.03em] text-text-primary">
            Activity
          </h2>
        </div>

        <div className="divide-y divide-border-default sm:hidden">
          {reversedActivity.slice(0, mobileActivityLimit).map((point) => (
            <MobileActivityRow
              key={point.snapshot.snapshotDate}
              point={point}
              isAmountsVisible={isAmountsVisible}
            />
          ))}
          {!activity.length ? (
            <div className="px-5 py-8 text-center text-sm text-text-secondary">
              No activity in this period.
            </div>
          ) : null}
          {reversedActivity.length > mobileActivityLimit ? (
            <div className="px-4 py-3">
              <button
                type="button"
                onClick={() => {
                  tap();
                  setMobileActivityLimit((current) => current + 10);
                }}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-bg-elevated px-4 py-2.5 text-sm font-semibold text-text-secondary"
              >
                Show older activity
              </button>
            </div>
          ) : null}
        </div>

        <div className="hidden overflow-x-auto sm:block">
          <table className="min-w-full text-sm">
            <thead className="bg-bg-elevated text-[11px] text-text-muted">
              <tr>
                <th className="px-5 py-2.5 text-left font-semibold">Date</th>
                <th className="px-5 py-2.5 text-right font-semibold">Value</th>
                <th className="px-5 py-2.5 text-right font-semibold">Invested</th>
                <th className="px-5 py-2.5 text-right font-semibold">Capital flow</th>
                <th className="px-5 py-2.5 text-right font-semibold">Market move</th>
                <th className="px-5 py-2.5 text-right font-semibold">Total P/L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default">
              {reversedActivity.map((point) => (
                <ActivityTableRow
                  key={point.snapshot.snapshotDate}
                  point={point}
                  isAmountsVisible={isAmountsVisible}
                />
              ))}
              {!activity.length ? (
                <tr>
                  <td className="px-5 py-8 text-center text-text-secondary" colSpan={6}>
                    No activity in this period.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function MarketMoveRow({
  label,
  move,
  isAmountsVisible,
}: {
  label: string;
  move: PortfolioActivityPoint | null;
  isAmountsVisible: boolean;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const change = move?.marketChangeAed ?? null;
  const returnPercent = move?.marketReturnPercent ?? null;

  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div>
        <div className="text-sm font-medium text-text-primary">{label}</div>
        <div className="mt-1 text-xs text-text-muted">
          {move ? formatDate(move.snapshot.snapshotDate) : "Not enough history"}
        </div>
      </div>
      <div className={`text-right font-mono text-sm font-semibold ${valueTone(change)}`}>
        {returnPercent !== null ? formatSignedPercent(returnPercent) : "—"}
        <div className="mt-1 text-xs font-normal">
          {change !== null ? formatSignedMoney(convertAed(change), displayCurrency, isAmountsVisible) : ""}
        </div>
      </div>
    </div>
  );
}

function ContributorList({
  label,
  holdings,
  isAmountsVisible,
  className = "",
}: {
  label: string;
  holdings: ComputedHolding[];
  isAmountsVisible: boolean;
  className?: string;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();

  return (
    <div className={className}>
      <div className="text-xs font-medium text-text-muted">{label}</div>
      <div className="mt-2 divide-y divide-border-default">
        {holdings.map((holding) => (
          <div key={holding.id} className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-text-primary">{holding.assetName}</div>
              <div className="mt-0.5 text-[11px] text-text-muted">{holding.ticker || holding.assetClass}</div>
            </div>
            <div className={`shrink-0 text-right font-mono text-xs font-semibold ${valueTone(holding.gainLossAed)}`}>
              {formatSignedMoney(convertAed(holding.gainLossAed), displayCurrency, isAmountsVisible)}
              <div className="mt-0.5 font-normal">{formatSignedPercent(holding.gainLossPct)}</div>
            </div>
          </div>
        ))}
        {!holdings.length ? (
          <div className="py-3 text-sm text-text-muted">None</div>
        ) : null}
      </div>
    </div>
  );
}

function ActivityTableRow({
  point,
  isAmountsVisible,
}: {
  point: PortfolioActivityPoint;
  isAmountsVisible: boolean;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const { snapshot, investedChangeAed, marketChangeAed } = point;

  return (
    <tr className="text-text-secondary">
      <td className="whitespace-nowrap px-5 py-2.5 font-medium text-text-primary">
        {formatDate(snapshot.snapshotDate)}
      </td>
      <td className="whitespace-nowrap px-5 py-2.5 text-right font-mono">
        {formatOrMask(convertAed(snapshot.totalValueAed), displayCurrency, isAmountsVisible)}
      </td>
      <td className="whitespace-nowrap px-5 py-2.5 text-right font-mono">
        {formatOrMask(convertAed(snapshot.totalInvestedAed), displayCurrency, isAmountsVisible)}
      </td>
      <td className="whitespace-nowrap px-5 py-2.5 text-right font-mono text-text-primary">
        {investedChangeAed === null || investedChangeAed === 0
          ? "—"
          : formatSignedMoney(convertAed(investedChangeAed), displayCurrency, isAmountsVisible)}
      </td>
      <td className={`whitespace-nowrap px-5 py-2.5 text-right font-mono ${valueTone(marketChangeAed)}`}>
        {marketChangeAed === null ? "—" : formatSignedMoney(convertAed(marketChangeAed), displayCurrency, isAmountsVisible)}
      </td>
      <td className={`whitespace-nowrap px-5 py-2.5 text-right font-mono ${valueTone(snapshot.totalGainLossAed)}`}>
        {formatSignedMoney(convertAed(snapshot.totalGainLossAed), displayCurrency, isAmountsVisible)}
      </td>
    </tr>
  );
}

function MobileActivityRow({
  point,
  isAmountsVisible,
}: {
  point: PortfolioActivityPoint;
  isAmountsVisible: boolean;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const { snapshot, investedChangeAed, marketChangeAed } = point;

  return (
    <div className="p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="text-sm font-semibold text-text-primary">{formatDate(snapshot.snapshotDate)}</div>
        <div className={`text-right font-mono text-sm font-semibold ${valueTone(snapshot.totalGainLossAed)}`}>
          {formatSignedMoney(convertAed(snapshot.totalGainLossAed), displayCurrency, isAmountsVisible)}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
        <ActivityValue label="Value" value={formatOrMask(convertAed(snapshot.totalValueAed), displayCurrency, isAmountsVisible)} />
        <ActivityValue label="Invested" value={formatOrMask(convertAed(snapshot.totalInvestedAed), displayCurrency, isAmountsVisible)} />
        <ActivityValue
          label="Capital flow"
          value={
            investedChangeAed === null || investedChangeAed === 0
              ? "—"
              : formatSignedMoney(convertAed(investedChangeAed), displayCurrency, isAmountsVisible)
          }
        />
        <ActivityValue
          label="Market move"
          value={marketChangeAed === null ? "—" : formatSignedMoney(convertAed(marketChangeAed), displayCurrency, isAmountsVisible)}
          tone={valueTone(marketChangeAed)}
        />
      </div>
    </div>
  );
}

function ActivityValue({
  label,
  value,
  tone = "text-text-primary",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <div className="text-text-muted">{label}</div>
      <div className={`mt-1 font-mono font-semibold ${tone}`}>{value}</div>
    </div>
  );
}
