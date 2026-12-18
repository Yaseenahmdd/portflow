import type { BenchmarkPoint } from "@/lib/benchmark-performance";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import type { PortfolioTransaction } from "@/lib/transactions";
import type { TotalReturnPoint } from "@/lib/total-return-series";

const USD_TO_AED_RATE = 3.6725;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface BenchmarkReturnSeries {
  points: TotalReturnPoint[];
  /** Capital with no recorded buy, counted from the first day of history. */
  undatedAed: number;
}

interface BenchmarkReturnOptions {
  inrToAedRate: number;
  /** Count every purchase since the first one instead of starting the range at its opening value. */
  includeOpeningGain?: boolean;
}

function getTradeFlows(transactions: PortfolioTransaction[], inrToAedRate: number) {
  return transactions
    .filter(({ type }) => type === "buy" || type === "sell")
    .map((transaction) => {
      const rate =
        transaction.currency === "AED"
          ? 1
          : transaction.currency === "USD"
            ? USD_TO_AED_RATE
            : transaction.fxRateToAed || inrToAedRate;
      const amount = (transaction.quantity || 0) * (transaction.price || 0);
      const fees = transaction.fees || 0;
      return {
        date: transaction.date,
        amountAed: (transaction.type === "buy" ? amount + fees : fees - amount) * rate,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** The day price history has to start from to cover every purchase. */
export function getBenchmarkStartDate(
  snapshots: PortfolioSnapshot[],
  transactions: PortfolioTransaction[]
) {
  return [
    ...snapshots.map(({ snapshotDate }) => snapshotDate),
    ...transactions.filter(({ type }) => type === "buy").map(({ date }) => date),
  ]
    .filter((date) => DATE_PATTERN.test(date))
    .sort()[0] as string | undefined;
}

/**
 * Daily return had the same money gone into the index: each buy buys the index that day and each
 * sale withdraws its proceeds. Percentages use the same base as getTotalReturnSeries, so the two
 * can be compared directly. Prices may be in
 * AED or USD, since the two are pegged; other currencies need converting first.
 */
export function getBenchmarkReturnSeries(
  snapshots: PortfolioSnapshot[],
  transactions: PortfolioTransaction[],
  prices: BenchmarkPoint[],
  { inrToAedRate, includeOpeningGain = false }: BenchmarkReturnOptions
): BenchmarkReturnSeries | null {
  const sorted = [...snapshots].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  const validPrices = prices
    .filter(({ date, price }) => DATE_PATTERN.test(date) && Number.isFinite(price) && price > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length || !validPrices.length) return null;

  let priceIndex = 0;
  const priceOn = (date: string) => {
    while (priceIndex + 1 < validPrices.length && validPrices[priceIndex + 1].date <= date) {
      priceIndex += 1;
    }
    return validPrices[priceIndex].price;
  };

  const flows = getTradeFlows(transactions, inrToAedRate);
  let flowIndex = 0;
  let units = 0;
  let netInvestedAed = 0;
  let undatedAed = 0;
  let realizedAed = 0;
  let soldCostAed = 0;
  let openingSoldCostAed = 0;
  let openingGainAed = 0;
  let started = false;

  const invest = (amountAed: number, date: string) => {
    units += amountAed / priceOn(date);
    netInvestedAed += amountAed;
  };

  const points = sorted.map((snapshot): TotalReturnPoint => {
    const date = snapshot.snapshotDate;
    const opensRange = !started && !includeOpeningGain;
    const previousIndex = flowIndex;
    while (flowIndex < flows.length && flows[flowIndex].date <= date) {
      // A range starts from the portfolio's value that day, which already reflects earlier trades.
      if (!opensRange) invest(flows[flowIndex].amountAed, flows[flowIndex].date);
      flowIndex += 1;
    }
    if (flowIndex !== previousIndex) {
      const activity = getTransactionPerformance(transactions, { endDate: date, inrToAedRate });
      realizedAed = activity.realizedGainAed;
      soldCostAed = activity.soldCostBasisAed;
    }

    // Cost still invested, less realized gains, is everything paid in less everything taken out.
    const recordedAed = snapshot.totalInvestedAed - realizedAed;
    if (!Number.isFinite(recordedAed) || !Number.isFinite(snapshot.totalValueAed)) {
      return { date, gainAed: null, returnPercent: null };
    }

    if (opensRange) {
      units = snapshot.totalValueAed / priceOn(date);
      netInvestedAed = recordedAed;
      openingSoldCostAed = soldCostAed;
      openingGainAed = snapshot.totalValueAed - recordedAed;
    } else {
      const unrecordedAed = recordedAed - netInvestedAed;
      if (!started) undatedAed = Math.max(0, unrecordedAed);
      invest(unrecordedAed, date);
    }
    started = true;

    const gainAed = units * priceOn(date) - netInvestedAed - openingGainAed;
    const baseAed = snapshot.totalInvestedAed + soldCostAed - openingSoldCostAed;
    return baseAed > 0
      ? { date, gainAed, returnPercent: (gainAed / baseAed) * 100 }
      : { date, gainAed: null, returnPercent: null };
  });

  return { points, undatedAed };
}
