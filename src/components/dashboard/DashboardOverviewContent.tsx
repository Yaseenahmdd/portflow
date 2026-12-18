"use client";

import { useMemo, useState } from "react";
import AllocationCharts from "@/components/AllocationCharts";
import PortfolioSummaryStrip from "@/components/PortfolioSummaryStrip";
import PortfolioTrendChart from "@/components/PortfolioTrendChart";
import DashboardRefreshNotices from "@/components/dashboard/DashboardRefreshNotices";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import { useBenchmarkHistory } from "@/hooks/useBenchmarkHistory";
import { getBenchmarkReturnSeries, getBenchmarkStartDate } from "@/lib/benchmark-return-series";
import WeightedPerformance, { useWeightedPerformance } from "./WeightedPerformance";
import { getBenchmarkName, type BenchmarkId } from "@/lib/benchmarks";
import { tap } from "@/lib/haptics";
import type { ComputedHolding } from "@/lib/constants";
import type { RefreshFailure } from "@/lib/dashboard/refresh";
import {
  filterSnapshotsByRange,
  HISTORY_RANGES,
  type HistoryRange,
} from "@/lib/portfolio-analytics";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTotalReturnSeries } from "@/lib/total-return-series";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";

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
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getDateSpan(snapshots: PortfolioSnapshot[]) {
  const first = snapshots[0];
  const latest = snapshots[snapshots.length - 1];

  if (!first || !latest) {
    return "No snapshots available";
  }

  if (first.snapshotDate === latest.snapshotDate) {
    return `${formatDate(first.snapshotDate)} · 1 snapshot available`;
  }

  return `${formatDate(first.snapshotDate)} – ${formatDate(latest.snapshotDate)}`;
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
}: DashboardOverviewContentProps) {
  const [selectedRange, setSelectedRange] = useState<HistoryRange>("1M");
  const [benchmark, setBenchmark] = useState<BenchmarkId | null>(null);
  const { displayCurrency, displayRate, convertAed } = useDisplayCurrency();
  const { transactions, inrToAedRate } = useDashboardStateContext();
  const filteredSnapshots = useMemo(
    () => filterSnapshotsByRange(snapshots, selectedRange),
    [selectedRange, snapshots]
  );
  const returnSeries = useMemo(
    () =>
      getTotalReturnSeries(filteredSnapshots, transactions, {
        inrToAedRate,
        includeOpeningGain: selectedRange === "ALL",
      }),
    [filteredSnapshots, inrToAedRate, selectedRange, transactions]
  );
  const benchmarkStart = useMemo(
    () => getBenchmarkStartDate(snapshots, transactions),
    [snapshots, transactions]
  );
  const benchmarkHistory = useBenchmarkHistory(
    benchmark,
    benchmarkStart,
    snapshots[snapshots.length - 1]?.snapshotDate
  );
  const weighted = useWeightedPerformance(
    filteredSnapshots, snapshots, transactions, inrToAedRate, holdings, benchmarkHistory.points
  );
  const benchmarkSeries = useMemo(
    () =>
      benchmark
        ? getBenchmarkReturnSeries(filteredSnapshots, transactions, benchmarkHistory.points, {
            inrToAedRate,
            includeOpeningGain: selectedRange === "ALL",
          })
        : null,
    [benchmark, benchmarkHistory.points, filteredSnapshots, inrToAedRate, selectedRange, transactions]
  );
  const periodReturn =
    returnSeries.length > 1 || selectedRange === "ALL" ? returnSeries[returnSeries.length - 1] : undefined;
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
  const periodLabel = selectedRange === "ALL" ? "All-time" : selectedRange;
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
    <>
      <PortfolioSummaryStrip
        holdingsCount={holdings.length}
        portfolioValue={convertAed(totalValue)}
        portfolioHistory={trendChartData}
        investedAmount={convertAed(totalInvested)}
        totalGainLoss={convertAed(allTimeReturn.totalAed)}
        totalGainLossPercent={allTimeReturn.percent}
        returnBreakdown={{
          unrealized: convertAed(allTimeReturn.unrealizedAed),
          realized: convertAed(allTimeReturn.realizedAed),
          dividends: convertAed(allTimeReturn.dividendsAed),
          fees: convertAed(allTimeReturn.feesAed),
          reviewCount: allTimeReturn.reviewCount,
        }}
        todayChange={todayChange === null ? null : convertAed(todayChange)}
        todayChangePercent={todayChangePercent}
        periodLabel={periodLabel}
        periodChange={
          periodReturn?.gainAed == null ? null : convertAed(periodReturn.gainAed)
        }
        periodReturnPercent={periodReturn?.returnPercent ?? null}
        isAmountsVisible={isAmountsVisible}
        displayCurrency={displayCurrency}
      />

      <DashboardRefreshNotices refreshError={refreshError} refreshFailures={refreshFailures} />

      <PortfolioTrendChart
        chartData={trendChartData}
        weighted={weighted}
        weightedSummary={
          <WeightedPerformance data={weighted} label={periodLabel}
            benchmark={benchmark ? getBenchmarkName(benchmark) : undefined} />
        }
        isAmountsVisible={isAmountsVisible}
        displayCurrency={displayCurrency}
        subtitle={getDateSpan(filteredSnapshots)}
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
            className="flex w-full items-center gap-0.5 sm:w-auto"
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
                    tap();
                    setSelectedRange(range.label);
                  }}
                  aria-pressed={active}
                  title={range.name}
                  className={`relative h-11 min-w-0 flex-1 px-1 text-[13px] font-medium transition sm:w-10 sm:flex-none ${
                    active
                      ? "text-text-primary after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-3.5 after:-translate-x-1/2 after:rounded-full after:bg-accent-violet"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  {range.label === "ALL" ? "All" : range.label}
                </button>
              );
            })}
          </div>
        }
      />

      <AllocationCharts
        holdings={holdings}
        totalValue={totalValue}
        totalInvested={totalInvested}
        displayCurrency={displayCurrency}
        displayRate={displayRate}
      />
    </>
  );
}
