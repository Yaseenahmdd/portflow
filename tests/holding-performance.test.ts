import assert from "node:assert/strict";
import test from "node:test";
import type { Holding } from "../src/lib/constants.ts";
import {
  buildHoldingPriceSeries,
  getBuyPerformance,
  getHoldingIndexReturn,
  getHoldingReturn,
  getHoldingTransactions,
  getNewsSymbol,
} from "../src/lib/holding-performance.ts";
import type { PortfolioTransaction } from "../src/lib/transactions.ts";
import { computeHolding } from "../src/lib/utils.ts";

function holding(overrides: Partial<Holding> = {}) {
  return computeHolding(
    {
      id: "h1",
      platform: "IBKR",
      assetName: "Example",
      ticker: "EX",
      assetClass: "Stocks",
      sector: "",
      geography: "US",
      risk: "Medium",
      quantity: 5,
      avgBuyPrice: 100,
      currentPrice: 120,
      currency: "AED",
      notes: "",
      priceSource: "alphavantage",
      ...overrides,
    },
    0.04
  );
}

function entry(type: PortfolioTransaction["type"], date: string, overrides: Partial<PortfolioTransaction> = {}): PortfolioTransaction {
  return {
    id: `${type}-${date}`,
    type,
    date,
    holdingId: "h1",
    platform: "IBKR",
    assetName: "Example",
    ticker: "EX",
    currency: "AED",
    notes: "",
    ...overrides,
  };
}

const buy = entry("buy", "2026-01-01", { quantity: 10, price: 100 });
const sell = entry("sell", "2026-01-05", { quantity: 5, price: 80 });
const dividend = entry("dividend", "2026-01-06", { amount: 20 });
const fee = entry("fee", "2026-01-07", { amount: 5 });

test("a holding's return adds sold shares, dividends and fees to its open gain", () => {
  const result = getHoldingReturn(holding(), [buy, sell, dividend, fee], 0.04);
  // Open +100, sold -100, dividends +20, fees -5, on 1,000 paid in.
  assert.equal(result.totalAed, 15);
  assert.equal(result.percent, 1.5);
  assert.equal(result.realizedAed, -100);
});

test("only this holding's activity counts, including unlinked entries on the same platform", () => {
  const unlinked = entry("dividend", "2026-02-01", { holdingId: undefined, ticker: "ex", amount: 1 });
  const elsewhere = entry("dividend", "2026-02-02", { holdingId: undefined, platform: "IG", amount: 1 });
  const other = entry("buy", "2026-02-03", { holdingId: "h2", quantity: 1, price: 1 });
  assert.deepEqual(
    getHoldingTransactions(holding(), [buy, unlinked, elsewhere, other]).map(({ id }) => id),
    [buy.id, unlinked.id]
  );
});

test("purchases stand in for buys when a holding has no activity", () => {
  const result = getHoldingTransactions(
    holding({ purchases: [{ quantity: 5, price: 100, date: "2026-01-01" }] }),
    [dividend]
  );
  assert.deepEqual(result.map(({ type }) => type), ["buy", "dividend"]);
});

test("fees inside the average price count towards a purchase without activity", () => {
  const bought = holding({ quantity: 10, avgBuyPrice: 60.6, currentPrice: 63, purchases: [{ quantity: 10, price: 60.2, date: "2026-01-01" }] });
  const gain = getBuyPerformance(bought, getHoldingTransactions(bought, []), 0.04).get("purchase-0")?.gainAed;
  assert.equal(gain?.toFixed(6), bought.gainLossAed.toFixed(6));
});

test("the index comparison invests on the same dates and needs them recorded", () => {
  const prices = [
    { date: "2026-01-01", price: 100 },
    { date: "2026-01-05", price: 200 },
    { date: "2026-01-10", price: 220 },
  ];
  const result = getHoldingIndexReturn(holding(), [buy, sell], prices, 0.04, "2026-01-10");
  // 10 units, less 400 / 200 = 2 sold, leaves 8 worth 1,760 plus 400 taken out, on 1,000 in.
  assert.equal(Math.round(result?.gainAed ?? NaN), 1160);
  assert.equal(Math.round(result?.returnPercent ?? NaN), 116);
  assert.equal(getHoldingIndexReturn(holding(), [], prices, 0.04, "2026-01-10"), null);
});

test("a fully sold holding can still be compared", () => {
  const prices = [
    { date: "2026-01-01", price: 100 },
    { date: "2026-01-05", price: 110 },
    { date: "2026-01-10", price: 300 },
  ];
  // Fractional dirhams leave a rounding residue that must not look like an undated purchase.
  const trades = [
    entry("buy", "2026-01-01", { quantity: 3, price: 33.1, fees: 0.1 }),
    entry("sell", "2026-01-05", { quantity: 3, price: 36.7, fees: 0.3 }),
  ];
  const result = getHoldingIndexReturn(holding({ quantity: 0, avgBuyPrice: 0 }), trades, prices, 0.04, "2026-01-10");
  // 99.4 buys 0.994 units; taking out 109.8 at 110 leaves -0.00418 units at 300, plus 10.4 already out.
  assert.equal(result?.gainAed.toFixed(2), "9.15");
});

test("each buy is measured on its own and together they match the total", () => {
  const trades = [
    entry("buy", "2026-01-01", { id: "a", quantity: 4, price: 100, fees: 2 }),
    entry("buy", "2026-01-02", { id: "b", quantity: 4, price: 150 }),
    entry("sell", "2026-01-05", { quantity: 6, price: 130, fees: 6 }),
  ];
  const result = getBuyPerformance(holding({ quantity: 2 }), trades, 0.04);
  // Oldest first: all 4 of a and 2 of b sold at 129 after fees; 2 of b left at 120.
  assert.deepEqual(result.get("a"), { gainAed: 114, percent: (114 / 402) * 100, soldShare: 1 });
  assert.deepEqual(result.get("b"), { gainAed: -102, percent: -17, soldShare: 0.5 });

  const averageCost = 1002 / 8;
  const total = getHoldingReturn(holding({ quantity: 2, avgBuyPrice: averageCost }), trades, 0.04).totalAed;
  assert.equal(total.toFixed(6), (114 - 102).toFixed(6));
});

test("a split or a purchase exchange rate does not distort a buy's gain", () => {
  const split = [
    entry("buy", "2026-01-01", { id: "a", quantity: 1, price: 400 }),
    entry("split", "2026-01-03", { splitRatio: 4 }),
  ];
  assert.equal(getBuyPerformance(holding({ quantity: 4 }), split, 0.04).get("a")?.gainAed, 80);

  const rupees = [entry("buy", "2026-01-01", { id: "a", quantity: 10, price: 100, currency: "INR", fxRateToAed: 0.05 })];
  const gain = getBuyPerformance(holding({ currency: "INR", quantity: 10 }), rupees, 0.04).get("a")?.gainAed;
  assert.equal(gain?.toFixed(6), "-2.000000");
});

test("trades are marked on the last trading day and today's price ends the line", () => {
  const series = buildHoldingPriceSeries(
    [
      { date: "2026-01-02", price: 100 },
      { date: "2026-01-05", price: 110 },
      { date: "2026-01-08", price: 999 },
    ],
    [entry("buy", "2025-12-01", { quantity: 1 }), entry("buy", "2026-01-04", { quantity: 2 }), entry("sell", "2026-01-05", { quantity: 1 })],
    "2026-01-08",
    120
  );
  assert.deepEqual(series, [
    { date: "2026-01-02", price: 100, bought: 2, sold: 0 },
    { date: "2026-01-05", price: 110, bought: 0, sold: 1 },
    { date: "2026-01-08", price: 120, bought: 0, sold: 0 },
  ]);
  assert.deepEqual(buildHoldingPriceSeries([], [buy], "2026-01-08", 120), []);
});

test("news symbols follow the exchange and skip funds", () => {
  assert.equal(getNewsSymbol(holding({ ticker: "META" })), "META");
  assert.equal(getNewsSymbol(holding({ ticker: "EMAAR", priceSource: "dfm" })), "EMAAR.AE");
  assert.equal(getNewsSymbol(holding({ ticker: "BTC", priceSource: "coingecko" })), "BTC-USD");
  assert.equal(getNewsSymbol(holding({ ticker: "NSE:GOLDBEES", geography: "India" })), "GOLDBEES.NS");
  assert.equal(getNewsSymbol(holding({ ticker: "", priceSource: "mfapi" })), null);
});
