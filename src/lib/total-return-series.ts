import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import type { PortfolioTransaction } from "@/lib/transactions";

export interface TotalReturnPoint {
  date: string;
  gainAed: number | null;
  returnPercent: number | null;
}

interface TotalReturnSeriesOptions {
  inrToAedRate: number;
  /** Count everything since the first purchase instead of starting the range at zero. */
  includeOpeningGain?: boolean;
}

/**
 * Daily total return: unrealized gain plus realized gains and dividends to date, minus
 * standalone fees. Percentages use invested capital plus the cost of positions sold in the range.
 */
export function getTotalReturnSeries(
  snapshots: PortfolioSnapshot[],
  transactions: PortfolioTransaction[],
  { inrToAedRate, includeOpeningGain = false }: TotalReturnSeriesOptions
): TotalReturnPoint[] {
  const sorted = [...snapshots].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  const returnDates = transactions
    .filter(({ type }) => type === "sell" || type === "dividend" || type === "fee")
    .map(({ date }) => date)
    .sort();

  let dateIndex = 0;
  let closedGainAed = 0;
  let soldCostAed = 0;
  let opening: { gainAed: number; soldCostAed: number } | null = includeOpeningGain
    ? { gainAed: 0, soldCostAed: 0 }
    : null;

  return sorted.map((snapshot) => {
    const date = snapshot.snapshotDate;
    const previousIndex = dateIndex;
    while (dateIndex < returnDates.length && returnDates[dateIndex] <= date) dateIndex += 1;

    if (dateIndex !== previousIndex) {
      const activity = getTransactionPerformance(transactions, { endDate: date, inrToAedRate });
      closedGainAed =
        activity.realizedGainAed + activity.dividendIncomeAed - activity.standaloneFeesAed;
      soldCostAed = activity.soldCostBasisAed;
    }

    const totalGainAed = snapshot.totalValueAed - snapshot.totalInvestedAed + closedGainAed;
    if (!Number.isFinite(totalGainAed)) return { date, gainAed: null, returnPercent: null };

    opening ??= { gainAed: totalGainAed, soldCostAed };
    const gainAed = totalGainAed - opening.gainAed;
    const baseAed = snapshot.totalInvestedAed + soldCostAed - opening.soldCostAed;

    return baseAed > 0
      ? { date, gainAed, returnPercent: (gainAed / baseAed) * 100 }
      : { date, gainAed: null, returnPercent: null };
  });
}
