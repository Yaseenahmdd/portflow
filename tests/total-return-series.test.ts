import assert from "node:assert/strict";
import test from "node:test";
import type { PortfolioSnapshot } from "../src/lib/portfolio-snapshots.ts";
import { getTotalReturnSeries } from "../src/lib/total-return-series.ts";
import type { PortfolioTransaction } from "../src/lib/transactions.ts";

function snapshot(snapshotDate: string, totalValueAed: number, totalInvestedAed: number): PortfolioSnapshot {
  return {
    snapshotDate,
    totalValueAed,
    totalInvestedAed,
    totalGainLossAed: totalValueAed - totalInvestedAed,
    holdingsCount: 1,
  };
}

function transaction(
  id: string,
  type: PortfolioTransaction["type"],
  date: string,
  overrides: Partial<PortfolioTransaction> = {}
): PortfolioTransaction {
  return {
    id,
    type,
    date,
    holdingId: "holding-1",
    platform: "IBKR",
    assetName: "Example",
    ticker: "EX",
    currency: "AED",
    quantity: 1,
    price: 10,
    notes: "",
    ...overrides,
  };
}

const buy = transaction("buy", "buy", "2026-01-01", { quantity: 10, price: 100 });
const sellHalfAtLoss = transaction("sell", "sell", "2026-01-03", { quantity: 5, price: 80 });

test("selling at a loss does not move total return", () => {
  const series = getTotalReturnSeries(
    [
      snapshot("2026-01-01", 1000, 1000),
      snapshot("2026-01-02", 800, 1000),
      snapshot("2026-01-03", 400, 500),
    ],
    [buy, sellHalfAtLoss],
    { inrToAedRate: 0.044, includeOpeningGain: true }
  );

  assert.deepEqual(series.map((point) => point.gainAed), [0, -200, -200]);
  assert.deepEqual(series.map((point) => point.returnPercent), [0, -20, -20]);
});

test("a range starts at zero and ignores sales before it", () => {
  const series = getTotalReturnSeries(
    [snapshot("2026-01-04", 400, 500), snapshot("2026-01-05", 450, 500)],
    [buy, sellHalfAtLoss],
    { inrToAedRate: 0.044 }
  );

  assert.deepEqual(series, [
    { date: "2026-01-04", gainAed: 0, returnPercent: 0 },
    { date: "2026-01-05", gainAed: 50, returnPercent: 10 },
  ]);
});

test("a day with no capital in the range has no return", () => {
  const [point] = getTotalReturnSeries([snapshot("2026-01-01", 0, 0)], [], {
    inrToAedRate: 0.044,
    includeOpeningGain: true,
  });

  assert.deepEqual(point, { date: "2026-01-01", gainAed: null, returnPercent: null });
});
