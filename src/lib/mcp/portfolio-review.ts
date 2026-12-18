import { getWeightedReturns } from "@/lib/weighted-returns";
import type { Holding } from "@/lib/constants";
import { indexReturnsOnDates, type BenchmarkPoint } from "@/lib/benchmark-performance";
import { addDays, type ReviewPeriod } from "@/lib/mcp/periods";
import { getContributionAdjustedPerformance, getPortfolioActivity } from "@/lib/portfolio-analytics";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import type { PortfolioTransaction } from "@/lib/transactions";

// An opening value older than this no longer describes the start of the period.
const MAX_OPENING_GAP_DAYS = 7;
const MAX_TRADES = 100;

export function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function roundOrNull(value: number | null) {
  return value === null || !Number.isFinite(value) ? null : round(value);
}

/**
 * The saved values that cover a period. The opening value is the last close
 * before it starts, so the first day's move is included.
 */
export function getPeriodSnapshots(snapshots: PortfolioSnapshot[], period: ReviewPeriod) {
  const sorted = [...snapshots].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  const inPeriod = sorted.filter(
    (snapshot) => snapshot.snapshotDate >= period.startDate && snapshot.snapshotDate <= period.endDate
  );
  const before = sorted.filter((snapshot) => snapshot.snapshotDate < period.startDate).at(-1);
  if (before && before.snapshotDate >= addDays(period.startDate, -MAX_OPENING_GAP_DAYS)) {
    return { snapshots: [before, ...inPeriod], hasOpening: true };
  }
  return { snapshots: inPeriod, hasOpening: false };
}

/** Daily returns with deposits, sales and dividends stripped out. */
function getDailyReturns(
  snapshots: PortfolioSnapshot[],
  transactions: PortfolioTransaction[],
  inrToAedRate: number
) {
  return getPortfolioActivity(snapshots).flatMap((point, index) => {
    if (index === 0 || point.marketChangeAed === null || point.investedChangeAed === null) return [];
    const previous = snapshots[index - 1];
    const activity = getTransactionPerformance(transactions, {
      startDate: addDays(previous.snapshotDate, 1),
      endDate: point.snapshot.snapshotDate,
      inrToAedRate,
    });
    // Selling moves gains out of the saved total; that is not a market loss.
    const changeAed =
      point.marketChangeAed + activity.realizedGainAed + activity.dividendIncomeAed - activity.standaloneFeesAed;
    const capitalAed = previous.totalValueAed + Math.max(point.investedChangeAed, 0);
    return capitalAed > 0
      ? [{ date: point.snapshot.snapshotDate, changeAed, percent: (changeAed / capitalAed) * 100 }]
      : [];
  });
}

type DailyReturn = ReturnType<typeof getDailyReturns>[number];

function getBiggestDrop(returns: DailyReturn[], openingDate: string) {
  let index = 1;
  let peak = 1;
  let peakDate = openingDate;
  let drop = { percent: 0, peakDate: openingDate, lowDate: openingDate };

  for (const day of returns) {
    index *= 1 + day.percent / 100;
    if (index > peak) {
      peak = index;
      peakDate = day.date;
    }
    const percent = (index / peak - 1) * 100;
    if (percent < drop.percent) drop = { percent, peakDate, lowDate: day.date };
  }
  return drop.percent < 0 ? { ...drop, percent: round(drop.percent) } : null;
}

function describeDay(day: DailyReturn | undefined) {
  return day ? { date: day.date, changeAed: round(day.changeAed), percent: round(day.percent) } : null;
}

export function describeTransaction(transaction: PortfolioTransaction) {
  const isTrade = transaction.type === "buy" || transaction.type === "sell";
  return {
    ...(transaction.addedBy ? { id: transaction.id, addedBy: transaction.addedBy } : {}),
    date: transaction.date,
    type: transaction.type,
    asset: transaction.assetName || null,
    ticker: transaction.ticker || null,
    platform: transaction.platform,
    currency: transaction.currency,
    quantity: transaction.quantity ?? null,
    price: transaction.price ?? null,
    amount: isTrade
      ? round((transaction.quantity ?? 0) * (transaction.price ?? 0))
      : transaction.amount ?? null,
    fees: transaction.fees ?? 0,
    ...(transaction.type === "fx"
      ? { receivedCurrency: transaction.targetCurrency, receivedAmount: transaction.targetAmount }
      : {}),
    ...(transaction.type === "split" ? { splitRatio: transaction.splitRatio } : {}),
  };
}

export function buildPeriodReview({
  period,
  snapshots,
  transactions,
  benchmarkPoints,
  holdings = [],
  inrToAedRate,
  today,
}: {
  period: ReviewPeriod;
  snapshots: PortfolioSnapshot[];
  transactions: PortfolioTransaction[];
  benchmarkPoints: BenchmarkPoint[] | null;
  holdings?: Holding[];
  inrToAedRate: number;
  today: string;
}) {
  const { snapshots: covered, hasOpening } = getPeriodSnapshots(snapshots, period);
  const opening = covered[0];
  const closing = covered.at(-1);
  if (!opening || !closing || covered.length < 2) return null;

  // The opening value already includes that day's trades.
  const firstDay = addDays(opening.snapshotDate, 1);
  const lastDay = closing.snapshotDate;
  const performance = getContributionAdjustedPerformance(covered);
  const activity = getTransactionPerformance(transactions, {
    startDate: firstDay,
    endDate: lastDay,
    inrToAedRate,
  });

  // Same formula as the History page.
  const returnAed =
    performance.adjustedChangeAed === null
      ? null
      : performance.adjustedChangeAed +
        activity.realizedGainAed +
        activity.dividendIncomeAed -
        activity.standaloneFeesAed;
  const returnBaseAed = closing.totalInvestedAed + activity.soldCostBasisAed;
  const returnPercent = returnAed !== null && returnBaseAed > 0 ? (returnAed / returnBaseAed) * 100 : null;
  const weighted = getWeightedReturns(covered, transactions, inrToAedRate, holdings);
  const benchmark = indexReturnsOnDates(benchmarkPoints ?? [], [opening.snapshotDate, lastDay]).at(-1);

  const dailyReturns = getDailyReturns(covered, transactions, inrToAedRate);
  const byReturn = [...dailyReturns].sort((a, b) => a.percent - b.percent);
  const periodTransactions = transactions
    .filter((item) => item.date >= firstDay && item.date <= lastDay)
    .sort((a, b) => a.date.localeCompare(b.date));

  const notes = [
    "Use twrPercent for period performance and S&P 500 total return comparison. returnPercent is return on cost.",
    "Weighted returns include cash and use end-of-day flows. Other valuation fields exclude ledger cash. Amounts are in AED unless specified.",
    "xirrPercent is annualised over the measured period. Short periods can produce extreme rates.",
    ...weighted.notes,
    "Portflow saves daily totals, not each holding's past value, so it cannot say which holdings drove the period.",
  ];
  if (!hasOpening) {
    notes.push(`No saved value exists just before ${period.startDate}, so this starts on ${opening.snapshotDate}.`);
  }
  if (lastDay < (period.endDate < today ? period.endDate : today)) {
    notes.push(`The latest saved value in this period is from ${lastDay}.`);
  }
  if (period.endDate >= today) notes.push("This period is not finished yet.");
  if (periodTransactions.length > MAX_TRADES) {
    notes.push(`Only the first ${MAX_TRADES} of ${periodTransactions.length} transactions are listed.`);
  }
  if (benchmark == null) notes.push("S&P 500 data was not available for this period.");
  notes.push(...activity.issues);

  return {
    period: { ...period, complete: period.endDate < today },
    measuredFrom: opening.snapshotDate,
    measuredTo: lastDay,
    openingValueAed: round(opening.totalValueAed),
    closingValueAed: round(closing.totalValueAed),
    valueChangeAed: round(closing.totalValueAed - opening.totalValueAed),
    netInvestedChangeAed: round(performance.estimatedContributionsAed),
    returnAed: roundOrNull(returnAed),
    returnPercent: roundOrNull(returnPercent),
    twrPercent: roundOrNull(weighted.twrPercent),
    xirrPercent: roundOrNull(weighted.xirrPercent),
    openingWithCashAed: roundOrNull(weighted.openingAed),
    closingWithCashAed: roundOrNull(weighted.closingAed),
    returnBreakdownAed: {
      unrealizedGainChange: roundOrNull(performance.adjustedChangeAed),
      realizedGain: round(activity.realizedGainAed),
      dividends: round(activity.dividendIncomeAed),
      standaloneFees: round(activity.standaloneFeesAed),
    },
    tradeFeesAed: round(activity.tradeFeesAed),
    cashDepositedAed: round(activity.depositsAed),
    cashWithdrawnAed: round(activity.withdrawalsAed),
    biggestDrop: getBiggestDrop(dailyReturns, opening.snapshotDate),
    bestDay: describeDay(byReturn.at(-1)),
    worstDay: describeDay(byReturn[0]),
    sp500: benchmark != null
      ? {
          returnPercent: round(benchmark),
          differencePercentagePoints:
            weighted.twrPercent === null ? null : round(weighted.twrPercent - benchmark),
        }
      : null,
    dividendSources: activity.incomeSources.map((source) => ({
      name: source.name,
      amountAed: round(source.amountAed),
    })),
    transactions: periodTransactions.slice(0, MAX_TRADES).map(describeTransaction),
    notes,
  };
}
