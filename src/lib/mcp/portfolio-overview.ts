import type { CashBalanceSummary } from "@/lib/cash-balances";
import type { ComputedHolding } from "@/lib/constants";
import { round } from "@/lib/mcp/portfolio-review";
import { getHoldingsDayChange } from "@/lib/portfolio-analytics";
import { getAllocation } from "@/lib/utils";

/** What the user owns now, at the prices Portflow last saved. */
export function buildPortfolioOverview(
  allHoldings: ComputedHolding[],
  cash: CashBalanceSummary,
  now = new Date()
) {
  const holdings = allHoldings.filter((holding) => holding.quantity > 0);
  const sum = (key: "currentValueAed" | "investedAmountAed" | "gainLossAed") =>
    holdings.reduce((total, holding) => total + holding[key], 0);
  const valueAed = sum("currentValueAed");
  const investedAed = sum("investedAmountAed");
  const gainAed = sum("gainLossAed");
  const today = getHoldingsDayChange(holdings, now);
  const allocation = (key: Parameters<typeof getAllocation>[1]) =>
    getAllocation(holdings, key, valueAed).map((item) => ({
      name: item.label,
      valueAed: round(item.value),
      percent: round(item.weight),
    }));

  return {
    asOf: now.toISOString(),
    totals: {
      holdingsValueAed: round(valueAed),
      investedAed: round(investedAed),
      unrealizedGainAed: round(gainAed),
      unrealizedGainPercent: investedAed > 0 ? round((gainAed / investedAed) * 100) : null,
      todayChangeAed: today.changeAed === null ? null : round(today.changeAed),
      todayChangePercent: today.changePercent === null ? null : round(today.changePercent),
      cashAed: round(cash.totalCashAed),
      netWorthAed: round(valueAed + cash.totalCashAed),
    },
    allocation: {
      byClass: allocation((holding) => holding.allocationClass ?? holding.assetClass),
      byGeography: allocation("geography"),
      bySector: allocation("sector"),
      byPlatform: allocation("platform"),
    },
    holdings: [...holdings]
      .sort((a, b) => b.currentValueAed - a.currentValueAed)
      .map((holding) => ({
        name: holding.assetName,
        ticker: holding.ticker || null,
        assetClass: holding.assetClass,
        sector: holding.sector || null,
        geography: holding.geography,
        risk: holding.risk,
        platform: holding.platform,
        currency: holding.currency,
        quantity: holding.quantity,
        averageBuyPrice: holding.avgBuyPrice,
        currentPrice: holding.currentPrice,
        valueAed: round(holding.currentValueAed),
        portfolioPercent: valueAed > 0 ? round((holding.currentValueAed / valueAed) * 100) : 0,
        unrealizedGainAed: round(holding.gainLossAed),
        unrealizedGainPercent: round(holding.gainLossPct),
        priceUpdatedAt: holding.priceAsOf ?? holding.lastPriceUpdate ?? null,
      })),
    cashAccounts: cash.accounts.map((account) => ({
      platform: account.platform,
      currency: account.currency,
      balance: round(account.balance),
      countedInNetWorth: account.includedInNetWorth,
    })),
    notes: [
      "Prices are from Portflow's last refresh; see priceUpdatedAt. They are not live.",
      "Allocation percentages exclude cash accounts.",
      "Cash is worked out from recorded activity, so it is wrong if deposits or trades are missing.",
    ],
  };
}
