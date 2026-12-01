import { USD_TO_AED, type ComputedHolding, type Currency, type Holding } from './constants';

/**
 * Format a number as money in the given currency.
 */
export function formatMoney(value: number, currency: Currency | string = 'AED'): string {
  if (currency === 'NONE') {
    return new Intl.NumberFormat('en-US', {
      style: 'decimal',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value || 0);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export function formatOrMask(value: number, currency: Currency | string = 'AED', isVisible: boolean = true): string {
  if (isVisible) return formatMoney(value, currency as Currency);

  const formatted = formatMoney(value, currency as Currency);
  const currencyMatch = formatted.match(/^\D+/);
  const currencyPrefix = currencyMatch?.[0].trim() || String(currency);

  return `${currencyPrefix} \u2022\u2022\u2022\u2022\u2022\u2022`;
}

/**
 * Safely parse a value to a finite number.
 */
export function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Get the conversion rate from a given currency to AED.
 */
export function getAedRate(currency: Currency, inrToAedRate: number): number {
  if (currency === 'AED') return 1;
  if (currency === 'USD') return USD_TO_AED;
  if (currency === 'INR') return inrToAedRate;
  return 1;
}

/**
 * Compute derived values for a holding.
 */
export function computeHolding(holding: Holding, inrToAedRate: number): ComputedHolding {
  const quantity = toNumber(holding.quantity);
  const avgBuyPrice = toNumber(holding.avgBuyPrice);
  const currentPrice = toNumber(holding.currentPrice);
  const rateToAed = getAedRate(holding.currency, inrToAedRate);

  const investedAmount = quantity * avgBuyPrice;
  const currentValue = quantity * currentPrice;
  const gainLoss = currentValue - investedAmount;
  const localGainLossPct = investedAmount ? (gainLoss / investedAmount) * 100 : 0;

  let investedAmountAed = investedAmount * rateToAed;
  const currentValueAed = currentValue * rateToAed;

  if (holding.purchases && holding.purchases.length > 0 && holding.currency === 'INR') {
    const totalPurchaseQuantity = holding.purchases.reduce(
      (sum, purchase) => sum + toNumber(purchase.quantity),
      0
    );
    const totalPurchaseCostAed = holding.purchases.reduce((sum, p) => {
      const q = toNumber(p.quantity);
      const pr = toNumber(p.price);
      const batchFxRate = p.fxRate ? toNumber(p.fxRate) : rateToAed;
      return sum + q * pr * batchFxRate;
    }, 0);
    investedAmountAed = totalPurchaseQuantity > 0
      ? quantity * (totalPurchaseCostAed / totalPurchaseQuantity)
      : investedAmount * rateToAed;
  }

  const gainLossAed = currentValueAed - investedAmountAed;
  const gainLossPct = investedAmountAed ? (gainLossAed / investedAmountAed) * 100 : 0;
  const previousClose = toNumber(holding.previousClose);
  const hasPreviousClose = previousClose > 0;
  const explicitDayChangePercent = holding.dayChangePercent;
  const resolvedDayGainPct = hasPreviousClose
    ? ((currentPrice - previousClose) / previousClose) * 100
    : isFiniteNumber(explicitDayChangePercent)
      ? explicitDayChangePercent
      : null;
  const previousPriceFromPercent =
    resolvedDayGainPct !== null ? currentPrice / (1 + resolvedDayGainPct / 100) : 0;
  const resolvedPreviousPrice = hasPreviousClose ? previousClose : previousPriceFromPercent;
  const hasDayGain = resolvedDayGainPct !== null && Number.isFinite(resolvedPreviousPrice) && resolvedPreviousPrice > 0;
  const dayGain = hasDayGain ? quantity * (currentPrice - resolvedPreviousPrice) : 0;
  const dayGainAed = dayGain * rateToAed;

  return {
    ...holding,
    quantity,
    avgBuyPrice,
    currentPrice,
    rateToAed,
    investedAmount,
    currentValue,
    gainLoss,
    localGainLossPct,
    gainLossPct,
    investedAmountAed,
    currentValueAed,
    gainLossAed,
    dayGainAed,
    dayGainPct: hasDayGain ? resolvedDayGainPct : null,
    hasDayGain,
  };
}

/**
 * Generate a unique ID.
 */
export function generateId(): string {
  return crypto.randomUUID();
}

/**
 * Compute portfolio-level allocation by a given key.
 */
export function getAllocation(
  holdings: ComputedHolding[],
  key: keyof ComputedHolding | ((holding: ComputedHolding) => string),
  totalValue: number,
  valueKey: "currentValueAed" | "investedAmountAed" = "currentValueAed"
): { label: string; value: number; weight: number }[] {
  const tv = totalValue || 1;
  const grouped = holdings.reduce<Record<string, number>>((acc, item) => {
    const label = (typeof key === "function" ? key(item) : String(item[key])) || 'Uncategorized';
    acc[label] = (acc[label] || 0) + item[valueKey];
    return acc;
  }, {});

  return Object.entries(grouped)
    .map(([label, value]) => ({ label, value, weight: (value / tv) * 100 }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Compact number format (e.g., 1.2K, 3.4M).
 */
export function compactNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

/**
 * Describe how fresh a holding's price is. Fund NAVs are published once per
 * trading day, so their NAV date says more than a relative time.
 */
export function formatQuoteAge(holding: Pick<Holding, 'priceSource' | 'priceAsOf' | 'lastPriceUpdate'>): string {
  if (holding.priceSource === 'mfapi' && holding.priceAsOf) {
    const navDate = new Date(holding.priceAsOf);
    if (Number.isFinite(navDate.getTime())) {
      return `NAV ${navDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}`;
    }
  }
  return timeAgo(holding.priceAsOf || holding.lastPriceUpdate);
}

/**
 * Format a relative time since a given ISO string.
 */
export function timeAgo(isoString: string | undefined): string {
  if (!isoString) return 'Never';
  const now = Date.now();
  const then = new Date(isoString).getTime();
  const diffMs = now - then;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}
