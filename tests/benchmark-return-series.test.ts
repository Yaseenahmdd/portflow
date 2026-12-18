import assert from "node:assert/strict";
import test from "node:test";
import { convertWithDailyRates } from "../src/lib/api/historical-prices.ts";
import { getBenchmarkReturnSeries, getBenchmarkStartDate } from "../src/lib/benchmark-return-series.ts";
import type { PortfolioSnapshot } from "../src/lib/portfolio-snapshots.ts";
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

function trade(type: "buy" | "sell", date: string, quantity: number, price: number): PortfolioTransaction {
  return {
    id: `${type}-${date}`,
    type,
    date,
    holdingId: "holding-1",
    platform: "IBKR",
    assetName: "Example",
    ticker: "EX",
    currency: "AED",
    quantity,
    price,
    notes: "",
  };
}

const prices = [
  { date: "2026-01-01", price: 100 },
  { date: "2026-01-02", price: 200 },
  { date: "2026-01-05", price: 220 },
];
const allTime = { inrToAedRate: 0.044, includeOpeningGain: true };

test("money added later only earns the index return from that day", () => {
  const series = getBenchmarkReturnSeries(
    [snapshot("2026-01-01", 100, 100), snapshot("2026-01-02", 1100, 1100), snapshot("2026-01-05", 1100, 1100)],
    [trade("buy", "2026-01-01", 1, 100), trade("buy", "2026-01-02", 10, 100)],
    prices,
    allTime
  );

  // 100 grows 120%; 1,000 grows 10%.
  assert.deepEqual(series?.points.map((point) => point.gainAed), [0, 100, 220]);
  assert.equal(series?.points[2].returnPercent, 20);
  assert.equal(series?.undatedAed, 0);
});

test("a sale withdraws its proceeds from the index", () => {
  const series = getBenchmarkReturnSeries(
    [snapshot("2026-01-01", 1000, 1000), snapshot("2026-01-02", 400, 500), snapshot("2026-01-05", 400, 500)],
    [trade("buy", "2026-01-01", 10, 100), trade("sell", "2026-01-02", 5, 80)],
    prices,
    allTime
  );

  // 10 units, less 400 / 200 = 2 units, leaves 8 units worth 1,760 plus 400 withdrawn.
  assert.equal(series?.points[2].gainAed, 1160);
  assert.equal(Math.round(series?.points[2].returnPercent ?? NaN), 116);
});

test("a purchase before the first snapshot starts on its own date", () => {
  const series = getBenchmarkReturnSeries(
    [snapshot("2026-01-02", 100, 100)],
    [trade("buy", "2026-01-01", 1, 100)],
    prices,
    allTime
  );

  assert.equal(series?.points[0].gainAed, 100);
});

test("capital without a recorded buy starts on the first day of history", () => {
  const series = getBenchmarkReturnSeries(
    [snapshot("2026-01-02", 500, 400), snapshot("2026-01-05", 500, 400)],
    [],
    prices,
    allTime
  );

  assert.equal(series?.undatedAed, 400);
  assert.ok(Math.abs((series?.points[1].gainAed ?? 0) - 40) < 1e-9);
});

test("a range starts at zero from the portfolio value that day", () => {
  const series = getBenchmarkReturnSeries(
    [snapshot("2026-01-02", 800, 1000), snapshot("2026-01-04", 800, 1000), snapshot("2026-01-05", 1800, 2000)],
    [trade("buy", "2026-01-01", 10, 100), trade("buy", "2026-01-05", 10, 100)],
    prices,
    { inrToAedRate: 0.044 }
  );

  // The weekend carries the last close; the new 1,000 is bought at the closing price.
  assert.deepEqual(series?.points.map((point) => Math.round(point.gainAed ?? NaN)), [0, 0, 80]);
  assert.equal(Math.round(series?.points[2].returnPercent ?? NaN), 4);
});

test("no prices means no comparison, and history starts at the first buy", () => {
  const snapshots = [snapshot("2026-01-02", 100, 100)];
  const transactions = [trade("buy", "2025-12-01", 1, 100)];
  assert.equal(getBenchmarkReturnSeries(snapshots, transactions, [], allTime), null);
  assert.equal(getBenchmarkStartDate(snapshots, transactions), "2025-12-01");
});

test("rupee prices convert at each day's rate, carried over missing days", () => {
  const converted = convertWithDailyRates(
    [
      { date: "2026-01-01", price: 100 },
      { date: "2026-01-03", price: 100 },
      { date: "2026-01-05", price: 100 },
    ],
    [
      { date: "2026-01-01", price: 0.5 },
      { date: "2026-01-02", price: 0.25 },
      { date: "2026-01-05", price: 0.75 },
    ]
  );

  assert.deepEqual(converted.map(({ price }) => price), [50, 25, 75]);
  assert.deepEqual(convertWithDailyRates([{ date: "2026-01-01", price: 100 }], []), []);
});
