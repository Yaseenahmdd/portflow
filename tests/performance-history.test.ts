import test from "node:test";
import assert from "node:assert/strict";
import { accountPerformanceStart, performanceHistory, performanceRange } from "../src/lib/performance-history.ts";
import { getWeightedReturns } from "../src/lib/weighted-returns.ts";
import { getTotalReturnSeries } from "../src/lib/total-return-series.ts";
import { getBenchmarkReturnSeries } from "../src/lib/benchmark-return-series.ts";
import { indexReturnsOnDates } from "../src/lib/benchmark-performance.ts";
import type { PortfolioTransaction } from "../src/lib/transactions.ts";

const start = "2025-07-31";
const previous = "2025-07-30";
const end = "2026-07-30";
const preset = JSON.stringify({userId:"one", date:start});
const snapshot = (snapshotDate: string, totalValueAed: number, totalInvestedAed: number) => ({
  snapshotDate, totalValueAed, totalInvestedAed,
  totalGainLossAed: totalValueAed - totalInvestedAed, holdingsCount: 1,
});
const history = [
  snapshot("2025-03-19", 80, 80), snapshot(previous, 100, 80),
  snapshot(start, 160, 130), snapshot(end, 176, 130),
];

test("inception defaults are private and an explicit full history choice wins", () => {
  assert.equal(accountPerformanceStart("one", undefined, end, preset), start);
  assert.equal(accountPerformanceStart("two", undefined, end, preset), null);
  assert.equal(accountPerformanceStart("one", "full", end, preset), null);
  assert.equal(accountPerformanceStart("one", previous, end, preset), previous);
  assert.equal(accountPerformanceStart("two", "2025-02-30", end), null);
  assert.equal(accountPerformanceStart("two", "2029-01-01", end), null);
  assert.equal(accountPerformanceStart("one", null, end, "invalid"), null);
});

test("opening holdings and first-day cash flows align TWR, cost and benchmark", () => {
  const rows = performanceHistory(history, start);
  const {filteredSnapshots, includeOpeningGain, activityStart} = performanceRange(rows, "ALL", start);
  assert.equal(filteredSnapshots[0].snapshotDate, previous);
  assert.equal(activityStart, start);
  assert.equal(includeOpeningGain, false);
  const entry = {platform:"Demo", assetName:"Fund", ticker:"TEST", currency:"AED", notes:""} as const;
  const trades: PortfolioTransaction[] = [
    {...entry,id:"a",date:"2025-03-19",type:"deposit",amount:80},
    {...entry,id:"b",date:"2025-03-19",type:"buy",quantity:1,price:80},
    {...entry,id:"c",date:start,type:"deposit",amount:50},
    {...entry,id:"d",date:start,type:"buy",quantity:1,price:50},
  ];
  const result = getWeightedReturns(filteredSnapshots, trades, 0.04);
  assert.equal(result.openingAed, 100);
  assert.equal(result.twrPercent?.toFixed(2), "21.00");
  const annual = result.xirrPercent! / 100;
  assert.ok(Math.abs(100 * (1+annual) + 50 * (1+annual)**(364/365) - 176) < 1e-6);
  const options = { includeOpeningGain, inrToAedRate: 0.04 };
  const prices = [{date:previous,price:100},{date:start,price:110},{date:end,price:121}];
  const cost = getTotalReturnSeries(rows, trades, options);
  const benchmark = getBenchmarkReturnSeries(rows, trades, prices, options);
  assert.equal(cost[0].gainAed, 0);
  assert.equal(cost.at(-1)?.gainAed, 26);
  assert.equal(benchmark?.points.at(-1)?.gainAed?.toFixed(2), "26.00");
  assert.equal(indexReturnsOnDates(prices,rows.map(row=>row.snapshotDate)).at(-1)?.toFixed(2), "21.00");
  assert.equal(getTotalReturnSeries(history,trades,{...options,includeOpeningGain:true}).at(-1)?.gainAed,46);
});

test("full history restores old rows, and short ranges cannot reach past inception", () => {
  const rows = performanceHistory(history, start);
  assert.equal(performanceRange(rows, "1Y", start).filteredSnapshots.length, 3);
  const restored = performanceRange(performanceHistory(history, null), "ALL", null);
  assert.deepEqual(restored.filteredSnapshots, history);
  assert.equal(restored.activityStart, null);
  assert.equal(restored.includeOpeningGain, true);
  assert.equal(history.length, 4);
});

test("skip stale opening values when no prior-day snapshot exists", () => {
  const rows = performanceHistory(history.filter(row => row.snapshotDate !== previous), start);
  assert.equal(rows[0].snapshotDate, start);
  assert.equal(performanceRange(rows, "ALL", start).activityStart, "2025-08-01");
  assert.deepEqual(performanceHistory([], start), []);
});
