import type { BenchmarkPoint } from "@/lib/benchmark-performance";
import { getBenchmarkReturnSeries, getBenchmarkStartDate } from "@/lib/benchmark-return-series";
import { isHongKongTicker, isLondonTicker, type ComputedHolding } from "@/lib/constants";
import type { HistoricalPricePoint } from "@/lib/historical-portfolio";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import { getTransactionPerformance, rateToAed, sortTransactions } from "@/lib/transaction-performance";
import type { PortfolioTransaction } from "@/lib/transactions";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Activity for one holding. Entries saved without a link match on ticker and platform. */
export function getHoldingTransactions(
  holding: ComputedHolding,
  transactions: PortfolioTransaction[]
): PortfolioTransaction[] {
  const ticker = holding.ticker.trim().toUpperCase();
  const platform = holding.platform.trim().toLowerCase();
  const linked = transactions.filter(
    (transaction) =>
      transaction.holdingId === holding.id ||
      (!transaction.holdingId &&
        Boolean(ticker) &&
        transaction.ticker.trim().toUpperCase() === ticker &&
        transaction.platform.trim().toLowerCase() === platform)
  );
  if (linked.some(({ type }) => type === "buy")) return linked;

  // Holdings added without Activity still carry their purchases.
  // Their average price can include broker fees the purchases leave out, so share those by cost.
  const recorded = holding.purchases || [];
  const recordedQuantity = recorded.reduce((sum, { quantity }) => sum + quantity, 0);
  const recordedCost = recorded.reduce((sum, { quantity, price }) => sum + quantity * price, 0);
  const unrecordedFees =
    holding.currency !== "INR" && Math.abs(recordedQuantity - holding.quantity) < 1e-9
      ? Math.max(0, holding.investedAmount - recordedCost)
      : 0;
  const purchases = recorded.map(
    (purchase, index): PortfolioTransaction => ({
      id: `purchase-${index}`,
      type: "buy",
      date: purchase.date,
      holdingId: holding.id,
      platform: holding.platform,
      assetName: holding.assetName,
      ticker: holding.ticker,
      currency: holding.currency,
      quantity: purchase.quantity,
      price: purchase.price,
      fxRateToAed: purchase.fxRate,
      fees: recordedCost > 0 ? unrecordedFees * ((purchase.quantity * purchase.price) / recordedCost) : 0,
      notes: "",
    })
  );
  return [...purchases, ...linked];
}

export interface HoldingReturn {
  totalAed: number;
  percent: number | null;
  unrealizedAed: number;
  realizedAed: number;
  dividendsAed: number;
  feesAed: number;
  reviewCount: number;
}

/** Everything this holding has made: open gain, closed trades and dividends, minus fees. */
export function getHoldingReturn(
  holding: ComputedHolding,
  holdingTransactions: PortfolioTransaction[],
  inrToAedRate: number
): HoldingReturn {
  const activity = getTransactionPerformance(holdingTransactions, { inrToAedRate });
  const totalAed =
    holding.gainLossAed +
    activity.realizedGainAed +
    activity.dividendIncomeAed -
    activity.standaloneFeesAed;
  const baseAed = holding.investedAmountAed + activity.soldCostBasisAed;
  return {
    totalAed,
    percent: baseAed > 0 ? (totalAed / baseAed) * 100 : null,
    unrealizedAed: holding.gainLossAed,
    realizedAed: activity.realizedGainAed,
    dividendsAed: activity.dividendIncomeAed,
    feesAed: activity.standaloneFeesAed,
    reviewCount: activity.issues.length,
  };
}

export interface BuyPerformance {
  gainAed: number;
  percent: number;
  /** How much of this buy has since been sold, from 0 to 1. */
  soldShare: number;
}

/**
 * What each buy has made, fees included: shares still held at today's price, sold ones at their
 * sale price. Sales use up the oldest buys first. Dividends are not split between buys.
 */
export function getBuyPerformance(
  holding: ComputedHolding,
  holdingTransactions: PortfolioTransaction[],
  inrToAedRate: number
): Map<string, BuyPerformance> {
  const lots: Array<{ id: string; bought: number; left: number; costAed: number; proceedsAed: number }> = [];

  for (const transaction of sortTransactions(holdingTransactions)) {
    const rate = rateToAed(transaction, inrToAedRate);
    const quantity = transaction.quantity || 0;
    const fees = transaction.fees || 0;

    if (transaction.type === "buy") {
      const costAed = (quantity * (transaction.price || 0) + fees) * rate;
      lots.push({ id: transaction.id, bought: quantity, left: quantity, costAed, proceedsAed: 0 });
    } else if (transaction.type === "split") {
      const ratio = transaction.splitRatio || 1;
      for (const lot of lots) {
        lot.bought *= ratio;
        lot.left *= ratio;
      }
    } else if (transaction.type === "sell" && quantity > 0) {
      const held = lots.reduce((sum, lot) => sum + lot.left, 0);
      // Selling more than was bought is a mistake in Activity, skipped by the return too.
      if (quantity - held > 1e-9) continue;
      const netPriceAed = ((transaction.price || 0) - fees / quantity) * rate;
      let toSell = quantity;
      for (const lot of lots) {
        const sold = Math.min(lot.left, toSell);
        lot.left -= sold;
        lot.proceedsAed += sold * netPriceAed;
        toSell -= sold;
      }
    }
  }

  const result = new Map<string, BuyPerformance>();
  for (const { id, bought, left, costAed, proceedsAed } of lots) {
    const stillHeld = left > 1e-9;
    if (costAed <= 0 || bought <= 0 || (stillHeld && holding.currentPrice <= 0)) continue;
    const gainAed = proceedsAed + (stillHeld ? left * holding.currentPrice * holding.rateToAed : 0) - costAed;
    result.set(id, { gainAed, percent: (gainAed / costAed) * 100, soldShare: stillHeld ? 1 - left / bought : 1 });
  }
  return result;
}

function todaySnapshot(holding: ComputedHolding, today: string): PortfolioSnapshot {
  return {
    snapshotDate: today,
    totalValueAed: holding.currentValueAed,
    totalInvestedAed: holding.investedAmountAed,
    totalGainLossAed: holding.gainLossAed,
    holdingsCount: 1,
  };
}

/** Return had each purchase gone into an index instead. Null when purchase dates are missing. */
export function getHoldingIndexReturn(
  holding: ComputedHolding,
  holdingTransactions: PortfolioTransaction[],
  prices: BenchmarkPoint[],
  inrToAedRate: number,
  today: string
) {
  const series = getBenchmarkReturnSeries(
    [todaySnapshot(holding, today)],
    holdingTransactions,
    prices,
    { inrToAedRate, includeOpeningGain: true }
  );
  const point = series?.points[0];
  if (!series || point?.gainAed == null || point.returnPercent === null) return null;
  // Money without a date would count as invested today, which flatters or hurts unfairly.
  const { soldCostBasisAed } = getTransactionPerformance(holdingTransactions, { inrToAedRate });
  if (series.undatedAed > (holding.investedAmountAed + soldCostBasisAed) * 0.01) return null;
  return { gainAed: point.gainAed, returnPercent: point.returnPercent };
}

/** First purchase, or undefined when none is dated. */
export function getFirstPurchaseDate(holdingTransactions: PortfolioTransaction[]) {
  return getBenchmarkStartDate([], holdingTransactions);
}

export interface HoldingPricePoint extends HistoricalPricePoint {
  bought: number;
  sold: number;
}

/**
 * Price history with trades marked on the day they happened, or the last trading day before it.
 * Marks sit on the price line, since recorded trade prices predate any later stock split.
 */
export function buildHoldingPriceSeries(
  history: HistoricalPricePoint[],
  holdingTransactions: PortfolioTransaction[],
  today: string,
  currentPrice: number
): HoldingPricePoint[] {
  const points = history
    .filter(({ date, price }) => DATE_PATTERN.test(date) && price > 0 && date < today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((point): HoldingPricePoint => ({ ...point, bought: 0, sold: 0 }));
  if (!points.length) return [];
  if (currentPrice > 0) points.push({ date: today, price: currentPrice, bought: 0, sold: 0 });

  for (const transaction of holdingTransactions) {
    if (transaction.type !== "buy" && transaction.type !== "sell") continue;
    if (!DATE_PATTERN.test(transaction.date) || transaction.date > today) continue;
    const point = points.findLast(({ date }) => date <= transaction.date);
    if (!point) continue;
    if (transaction.type === "buy") point.bought += transaction.quantity || 0;
    else point.sold += transaction.quantity || 0;
  }
  return points;
}

/** Yahoo symbol to look up headlines for, or null when the holding has no company news. */
export function getNewsSymbol(holding: Pick<ComputedHolding, "ticker" | "geography" | "priceSource">) {
  const ticker = holding.ticker.trim().toUpperCase();
  if (!ticker) return null;
  if (holding.priceSource === "coingecko") return `${ticker}-USD`;
  if (holding.priceSource === "dfm") return `${ticker}.AE`;
  if (holding.priceSource !== "alphavantage") return null;
  if (isHongKongTicker(ticker) || isLondonTicker(ticker) || ticker.endsWith(".NS")) return ticker;
  return holding.geography === "India" ? `${ticker.replace(/^NSE:/, "")}.NS` : ticker;
}
