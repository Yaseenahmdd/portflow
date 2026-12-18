import test from "node:test";
import assert from "node:assert/strict";
import { indexReturnsOnDates } from "../src/lib/benchmark-performance.ts";
import { getWeightedReturns } from "../src/lib/weighted-returns.ts";
import { xirrPercent } from "../src/lib/xirr.ts";
import type { PortfolioTransaction } from "../src/lib/transactions.ts";
import { buildPeriodReview } from "../src/lib/mcp/portfolio-review.ts";
import { parseReviewPeriod } from "../src/lib/mcp/periods.ts";

const a = "2026-01-01", b = "2026-07-01", c = "2027-01-01";
function close(snapshotDate: string, totalValueAed: number, totalInvestedAed = 100) {
  return { snapshotDate, totalValueAed, totalInvestedAed, holdingsCount: 1,
    totalGainLossAed: totalValueAed - totalInvestedAed };
}
function tx(date: string, type: PortfolioTransaction["type"], extra: Partial<PortfolioTransaction>): PortfolioTransaction {
  return { date, type, id: date + type, platform: "A", assetName: "Stock",
    ticker: "X", notes: "", currency: "AED", ...extra };
}
function near(actual: number | null, expected: number) {
  assert.ok(actual != null && Math.abs(actual - expected) < 0.00001, `${actual} vs ${expected}`);
}

test("XIRR matches the Microsoft Excel example with irregular dates", () => {
  near(xirrPercent([
    { date: "2008-01-01", amount: -10000 }, { date: "2008-03-01", amount: 2750 },
    { date: "2008-10-30", amount: 4250 }, { date: "2009-02-15", amount: 3250 },
    { date: "2009-04-01", amount: 2750 },
  ]), 37.3362535);
});

test("XIRR handles losses, identical dates, and ambiguous roots", () => {
  near(xirrPercent([{date:a,amount:-100},{date:c,amount:50}]), -50);
  assert.equal(xirrPercent([{date:a,amount:-100},{date:a,amount:110}]), null);
  assert.equal(xirrPercent([{date:a,amount:-100},{date:c,amount:230},{date:"2028-01-01",amount:-132}]), null);
});

const year = [close(a, 10000, 10000), close(b, 18000, 16000), close(c, 16200, 16000)];
const funding = [tx(b, "buy", {quantity:1, price:6000}), tx(b, "deposit", {amount:6000})];
test("20% then -10% compounds to 8% even with a mid-year deposit", () => {
  const result = getWeightedReturns(year, funding, 0.04);
  near(result.twrPercent, 8);
  near(result.xirrPercent, 1.53689874);
  assert.deepEqual(result.notes, []);
  near(result.points[1].twrPercent, 20);
});

test("reconstruction covers only the deficit after available cash on the same platform", () => {
  const result = getWeightedReturns([close(a,100),close(c,150,150)], [
    tx(b, "deposit", {amount:20}), tx(b, "deposit", {platform:"B",amount:50}),
    tx(b, "buy", {id:"holding-import-1",quantity:1,price:50}),
  ],0.04);
  near(result.twrPercent,0);
  near(result.xirrPercent,0);
  near(result.closingAed,200);
  assert.match(result.notes.join(" "), /Estimated funding for 1.*Modified Dietz/);
});

test("withdrawals, pre-range sales, reinvestment, dividends, split and fees", () => {
  const result = getWeightedReturns([close(b,100),close(c,170,170)], [
    tx(a,"sell",{quantity:1,price:100}),tx(b,"withdrawal",{amount:10}),
    tx(c,"withdrawal",{amount:20}),tx(c,"buy",{quantity:1,price:70,fees:1}),
    tx(c,"dividend",{amount:10}),tx(c,"fee",{amount:2}),tx(c,"split",{splitRatio:2}),
  ],0.04);
  near(result.openingAed,190);
  near(result.closingAed,177);
  near(result.twrPercent,700/190);
});

test("FX is internal, same-day deposit is counted once and manual cash stays in snapshots", () => {
  const flows = [tx(b,"deposit",{amount:367.25}),tx(b,"fx",{amount:367.25,targetCurrency:"USD",targetAmount:100})];
  near(getWeightedReturns([close(a,100),close(b,100)],flows,0.04).twrPercent,0);
  near(getWeightedReturns([close(a,100),close(b,467.25)],flows,0.04,
    [{assetClass:"Cash",platform:"A",currency:"USD"}]).twrPercent,0);
});

test("a cash flow in a gap uses elapsed days, not the next valuation date", () => {
  const result = getWeightedReturns([close(a,100),close(c,130)], [tx(b,"deposit",{amount:100})],0.04);
  near(result.twrPercent, 3000/(100+100*184/365));
});

test("small INR cost drift is flagged and does not create a deposit", () => {
  const result = getWeightedReturns([close(a,100),close(c,101,100.1)],[],0.04,
    [{assetClass:"Stocks",platform:"Groww",currency:"INR"}]);
  near(result.twrPercent,1);
  near(result.xirrPercent,1);
  assert.match(result.notes.join(" "),/INR exchange/);
});

test("a sale followed by another purchase uses proceeds instead of new funding", () => {
  const result = getWeightedReturns([close(a,100),close(b,0,0),close(c,110,110)],[
    tx(b,"sell",{quantity:1,price:110}),tx(c,"buy",{quantity:1,price:110}),
  ],0.04);
  near(result.twrPercent,10);
  near(result.xirrPercent,10);
  assert.deepEqual(result.notes,[]);
});

test("INR flows use their own transaction FX rate and ignore activity beyond the close", () => {
  const result = getWeightedReturns([close(a,100),close(b,100),close(c,110)],[
    tx(b,"deposit",{amount:1000,currency:"INR",fxRateToAed:0.05}),
    tx("2027-01-03","withdrawal",{amount:100}),
  ],0.04);
  near(result.closingAed,160);
  near(result.twrPercent,100*10/150);
});

test("do not publish a gain from an unexplained change in cost or one close", () => {
  for (const rows of [[close(a,100)], [close(a,100), close(c,500,500)]]) {
    const result = getWeightedReturns(rows,[],0.04);
    assert.equal(result.twrPercent,null);
    assert.equal(result.xirrPercent,null);
  }
});

test("one missing trade leaves the rest of the chart visible and adjusts both returns", () => {
  const rows = [close(a, 100), close(b, 160, 150), close(c, 176, 150)];
  const estimated = getWeightedReturns(rows, [], 0.04);
  const recorded = getWeightedReturns(rows, [
    tx(b, "deposit", {amount: 50}), tx(b, "buy", {quantity: 1, price: 50}),
  ], 0.04);
  near(estimated.twrPercent, 21);
  near(estimated.xirrPercent, recorded.xirrPercent!);
  assert.deepEqual(estimated.points, recorded.points);
  assert.match(estimated.notes.join(" "), /Estimated capital movements.*2026-07-01/);
  assert.deepEqual(recorded.notes, []);
});

test("a change in book cost alone does not generate a fictitious loss", () => {
  const result = getWeightedReturns([close(a, 100), close(b, 100, 140), close(c, 110, 140)], [], 0.04);
  near(result.twrPercent, 10);
  near(result.xirrPercent, 10);
});

test("a deposit with an unmatched holdings increase is not inferred a second time", () => {
  const rows = [close(a, 100), close(b, 150, 150), close(c, 160, 150)];
  const result = getWeightedReturns(rows, [tx(b, "deposit", {amount: 50})], 0.04);
  assert.equal(result.twrPercent, null);
  assert.match(result.notes.join(" "), /overlap/);
});

test("benchmark aligns to prior closes and refuses missing opening prices", () => {
  const points = [{date:b,price:120},{date:c,price:150}];
  assert.deepEqual(indexReturnsOnDates(points,[a,b,c]), [null,null,null]);
  assert.deepEqual(indexReturnsOnDates(points,[b,"2026-07-04",c]), [0,0,25]);
});

test("review compares TWR against index total return and keeps return on cost", () => {
  const result = buildPeriodReview({period:parseReviewPeriod("2026-01-02..2027-01-01")!,
    snapshots:year,transactions:funding,benchmarkPoints:[{date:a,price:100},{date:c,price:105}],
    inrToAedRate:0.04,today:"2027-01-02"});
  assert.equal(result?.twrPercent,8);
  assert.equal(result?.xirrPercent,1.54);
  assert.equal(result?.returnPercent,1.25);
  assert.equal(result?.sp500?.differencePercentagePoints,3);
});
