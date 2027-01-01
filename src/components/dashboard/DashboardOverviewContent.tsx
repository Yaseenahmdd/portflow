"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import DashboardRefreshNotices from "@/components/dashboard/DashboardRefreshNotices";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import { useBenchmarkHistory } from "@/hooks/useBenchmarkHistory";
import { getBenchmarkReturnSeries, getBenchmarkStartDate } from "@/lib/benchmark-return-series";
import WeightedPerformance, { usePerformanceWindow, useWeightedPerformance } from "./WeightedPerformance";
import { getBenchmarkName, type BenchmarkId } from "@/lib/benchmarks";
import type { ComputedHolding } from "@/lib/constants";
import type { RefreshFailure } from "@/lib/dashboard/refresh";
import {
  HISTORY_RANGES,
  type HistoryRange,
} from "@/lib/portfolio-analytics";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTotalReturnSeries } from "@/lib/total-return-series";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import NetWorthCard from "@/components/overview/NetWorthCard";
import AllocationTreemap from "@/components/overview/AllocationTreemap";
import TopMovers from "@/components/overview/TopMovers";
import { timeAgo } from "@/lib/utils";

// The charts sit below the net worth card, and Recharts is the heaviest
// library here, so the card paints first and the charts load just after.
const PortfolioTrendChart = dynamic(() => import("@/components/PortfolioTrendChart"), {
  ssr: false,
  loading: () => <div className="skeleton h-[420px] rounded-[24px]" />,
});
const AllocationCharts = dynamic(() => import("@/components/AllocationCharts"), {
  ssr: false,
  loading: () => <div className="skeleton h-[360px] rounded-[24px]" />,
});

interface DashboardOverviewContentProps {
  holdings: ComputedHolding[];
  totalValue: number;
  totalInvested: number;
  totalGainLoss: number;
  totalGainLossPercent: number;
  todayChange: number | null;
  todayChangePercent: number | null;
  isAmountsVisible: boolean;
  snapshots: PortfolioSnapshot[];
  refreshError: string | null;
  refreshFailures: RefreshFailure[];
  latestRefreshAt: string | null;
  isRefreshing: boolean;
  onBuildHistory?: () => Promise<string>;
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}


export default function DashboardOverviewContent({
  holdings,
  totalValue,
  totalInvested,
  totalGainLoss,
  totalGainLossPercent,
  todayChange,
  todayChangePercent,
  isAmountsVisible,
  snapshots,
  refreshError,
  refreshFailures,
  latestRefreshAt,
  onBuildHistory,
  isRefreshing,
}: DashboardOverviewContentProps) {
  const [selectedRange, setSelectedRange] = useState<HistoryRange>("1M");
  const [benchmark, setBenchmark] = useState<BenchmarkId | null>(null);
  const { displayCurrency, displayRate, convertAed } = useDisplayCurrency();
  const { transactions, inrToAedRate, activityEngineReady, activityReconciliation } = useDashboardStateContext();
  const issueCount = activityEngineReady ? activityReconciliation.issues.length : 0;
  const { history, performanceStart, filteredSnapshots, includeOpeningGain, periodLabel } =
    usePerformanceWindow(snapshots, selectedRange);
  const returnSeries = useMemo(
    () =>
      getTotalReturnSeries(filteredSnapshots, transactions, {
        inrToAedRate,
        includeOpeningGain,
      }),
    [filteredSnapshots, inrToAedRate, includeOpeningGain, transactions]
  );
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
  const benchmarkSeries = useMemo(
    () =>
      benchmark
        ? getBenchmarkReturnSeries(filteredSnapshots, transactions, benchmarkHistory.points, {
            inrToAedRate,
            includeOpeningGain,
          })
        : null,
    [benchmark, benchmarkHistory.points, filteredSnapshots, inrToAedRate, includeOpeningGain, transactions]
  );
  const trendChartData = useMemo(
    () =>
      filteredSnapshots.map((snapshot, index) => {
        const point = returnSeries[index];
        const benchmarkPoint = benchmarkSeries?.points[index];
        return {
          date: snapshot.snapshotDate,
          invested: snapshot.totalInvestedAed * displayRate,
          value: snapshot.totalValueAed * displayRate,
          performance: point.returnPercent,
          performanceGain: point.gainAed === null ? null : point.gainAed * displayRate,
          benchmark: benchmarkPoint?.returnPercent ?? null,
          benchmarkGain: benchmarkPoint?.gainAed == null ? null : benchmarkPoint.gainAed * displayRate,
        };
      }),
    [benchmarkSeries, displayRate, filteredSnapshots, returnSeries]
  );
  const allTimeReturn = useMemo(() => {
    const activity = getTransactionPerformance(transactions, { inrToAedRate });
    const totalAed =
      totalGainLoss + activity.realizedGainAed + activity.dividendIncomeAed - activity.standaloneFeesAed;
    const baseAed = totalInvested + activity.soldCostBasisAed;
    return {
      totalAed,
      percent: baseAed > 0 ? (totalAed / baseAed) * 100 : totalGainLossPercent,
      unrealizedAed: totalGainLoss,
      realizedAed: activity.realizedGainAed,
      dividendsAed: activity.dividendIncomeAed,
      feesAed: activity.standaloneFeesAed,
      reviewCount: activity.issues.length,
    };
  }, [inrToAedRate, totalGainLoss, totalGainLossPercent, totalInvested, transactions]);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:gap-4">
      <div className="min-w-0 lg:col-span-12 empty:hidden">
        <DashboardRefreshNotices refreshError={refreshError} refreshFailures={refreshFailures} />
      </div>

      {/* While these stay unfixed, holdings can't follow Activity and today's
          value isn't added to history. */}
      {issueCount ? (
        <Link
          href="/dashboard/transactions"
          className="app-press flex items-center justify-between gap-3 rounded-2xl bg-accent-amber/10 px-4 py-3 text-[14px] text-text-primary lg:col-span-12"
        >
          <span>{issueCount} Activity {issueCount === 1 ? "entry needs" : "entries need"} fixing</span>
          <span className="text-text-muted" aria-hidden="true">›</span>
        </Link>
      ) : null}

      <div className="min-w-0 lg:col-span-7">
        <NetWorthCard
          currency={displayCurrency}
          value={convertAed(totalValue)}
          invested={convertAed(totalInvested)}
          totalReturn={convertAed(allTimeReturn.totalAed)}
          totalReturnPercent={allTimeReturn.percent}
          breakdown={{
            unrealized: convertAed(allTimeReturn.unrealizedAed),
            realized: convertAed(allTimeReturn.realizedAed),
            dividends: convertAed(allTimeReturn.dividendsAed),
            fees: convertAed(allTimeReturn.feesAed),
            reviewCount: allTimeReturn.reviewCount,
          }}
          todayChange={todayChange === null ? null : convertAed(todayChange)}
          todayChangePercent={todayChangePercent}
          history={trendChartData}
          onBuildHistory={onBuildHistory}
          performanceStartLabel={
            performanceStart && snapshots.length > 1 && trendChartData.length < 2 ? formatDate(performanceStart) : null
          }
          periodLabel={periodLabel}
          updatedLabel={isRefreshing ? "Refreshing…" : latestRefreshAt && !/^just/i.test(timeAgo(latestRefreshAt)) ? `Updated ${timeAgo(latestRefreshAt)}` : null}
          isAmountsVisible={isAmountsVisible}
        />
      </div>

      <div className="min-w-0 lg:col-span-5">
        <AllocationTreemap holdings={holdings} />
      </div>

      <div className="min-w-0 pt-2 lg:order-last lg:col-span-4 lg:pt-0">
        <TopMovers holdings={holdings} convert={convertAed} isAmountsVisible={isAmountsVisible} />
      </div>

      <div className="min-w-0 lg:col-span-8">
      <PortfolioTrendChart
        chartData={trendChartData}
        weighted={weighted}
        weightedSummary={
          <WeightedPerformance data={weighted} label={periodLabel}
            benchmark={benchmark ? getBenchmarkName(benchmark) : undefined} />
        }
        isAmountsVisible={isAmountsVisible}
        displayCurrency={displayCurrency}
        minimumDataPoints={2}
        benchmark={{
          selected: benchmark,
          onSelect: setBenchmark,
          loading: benchmarkHistory.loading,
          error: benchmarkHistory.error,
          note:
            benchmarkSeries && benchmarkSeries.undatedAed > totalInvested * 0.01
              ? "Some holdings have no purchase date, so they're counted from the first day of your history."
              : undefined,
        }}
        emptyMessage={`Not enough history for ${periodLabel}.`}
        headerAction={
          <div
            className="e-range w-full sm:w-auto"
            role="group"
            aria-label="Select performance period"
          >
            {HISTORY_RANGES.map((range) => {
              const active = selectedRange === range.label;

              return (
                <button
                  key={range.label}
                  type="button"
                  onClick={() => {
                    setSelectedRange(range.label);
                  }}
                  aria-pressed={active}
                  title={range.name}

                >
                  {range.label === "ALL" ? "All" : range.label}
                </button>
              );
            })}
          </div>
        }
      />
      </div>

      <div className="min-w-0 lg:order-last lg:col-span-12">
        <AllocationCharts
          holdings={holdings}
          totalValue={totalValue}
          totalInvested={totalInvested}
          displayCurrency={displayCurrency}
          displayRate={displayRate}
        />
      </div>
    </div>
  );
}
