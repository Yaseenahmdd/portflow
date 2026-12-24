import assert from "node:assert/strict";
import test from "node:test";
import { fetchStockQuote, selectYahooQuote } from "../src/lib/api/alphavantage.ts";

const preStart = Date.parse("2026-09-24T08:00:00Z") / 1000;
const preEnd = Date.parse("2026-09-24T13:30:00Z") / 1000;
const barTime = Date.parse("2026-09-24T12:05:00Z") / 1000;
const chart = {
  meta: {
    regularMarketPrice: 100,
    regularMarketTime: Date.parse("2026-09-23T20:00:00Z") / 1000,
    chartPreviousClose: 100,
    currentTradingPeriod: { pre: { start: preStart, end: preEnd } },
  },
  timestamp: [preStart - 60, barTime],
  indicators: { quote: [{ close: [99, 104] }] },
};

test("US premarket bar drives the quote and its change from the prior close", () => {
  const quote = selectYahooQuote(chart, "IBIT", barTime + 60);
  assert.equal(quote?.price, 104);
  assert.equal(quote?.previousClose, 100);
  assert.equal(quote?.changePercent, "4.00%");
  assert.equal(quote?.priceSession, "pre-market");
  assert.equal(quote?.priceAsOf, "2026-09-24T12:05:00.000Z");
});

test("premarket bars are ignored after the regular session begins", () => {
  const quote = selectYahooQuote(chart, "IBIT", preEnd);
  assert.equal(quote?.price, 100);
  assert.equal(quote?.priceSession, undefined);
});

test("without a premarket trade, the regular quote remains in use", () => {
  const quote = selectYahooQuote({ ...chart, timestamp: [preStart - 60], indicators: { quote: [{ close: [99] }] } }, "IBIT", barTime + 60);
  assert.equal(quote?.price, 100);
  assert.equal(quote?.priceSession, undefined);
});

test("Indian listings never use the US premarket window", () => {
  const quote = selectYahooQuote(chart, "NSE:HDFCAMC", barTime + 60);
  assert.equal(quote?.price, 100);
  assert.equal(quote?.priceSession, undefined);
});

test("London listings never use the US premarket window", () => {
  const quote = selectYahooQuote({ ...chart, meta: { ...chart.meta, currency: "USD" } }, "VWRA.L", barTime + 60);
  assert.equal(quote?.price, 100);
  assert.equal(quote?.priceSession, undefined);
});

test("London listings quoted outside USD are skipped", () => {
  assert.equal(selectYahooQuote({ ...chart, meta: { ...chart.meta, currency: "GBp" } }, "VUSA.L", barTime + 60), null);
  assert.equal(selectYahooQuote(chart, "VWRA.L", barTime + 60), null);
});

test("premarket moves are measured from the last regular close, not Yahoo's stale chartPreviousClose", () => {
  // Monday pre-market: Yahoo still reports Thursday's close as chartPreviousClose.
  const quote = selectYahooQuote(
    {
      ...chart,
      meta: { ...chart.meta, regularMarketPrice: 161.48, chartPreviousClose: 156.14 },
      indicators: { quote: [{ close: [161.48, 159.47] }] },
    },
    "VST",
    barTime + 60
  );
  assert.equal(quote?.price, 159.47);
  assert.equal(quote?.previousClose, 161.48);
  assert.equal(quote?.changePercent, "-1.24%");
});

// Yahoo's range=1d answer when it still covers only the previous session.
const previousSession = { ...chart, timestamp: [preStart - 60], indicators: { quote: [{ close: [99] }] } };

function mockYahooCharts(t: test.TestContext, nowSeconds: number, rangeChart: object, windowChart: object | null) {
  const windows: Array<[number, number]> = [];
  t.mock.timers.enable({ apis: ["Date"], now: nowSeconds * 1000 });
  t.mock.method(console, "error", () => {});
  const fetchMock = t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const params = new URL(String(input)).searchParams;
    if (!params.has("period1")) return Response.json({ chart: { result: [rangeChart] } });
    windows.push([Number(params.get("period1")), Number(params.get("period2"))]);
    return windowChart ? Response.json({ chart: { result: [windowChart] } }) : new Response("", { status: 500 });
  });
  return { windows, requestCount: () => fetchMock.mock.callCount() };
}

test("today's premarket window is requested when range=1d stops at the previous session", async (t) => {
  const now = barTime + 60;
  const yahoo = mockYahooCharts(t, now, previousSession, chart);
  const quote = await fetchStockQuote("IBIT");
  assert.deepEqual(yahoo.windows, [[preStart, now + 60]]);
  assert.equal(quote?.price, 104);
  assert.equal(quote?.previousClose, 100);
  assert.equal(quote?.priceSession, "pre-market");
});

test("no second request is made when range=1d already has premarket trades", async (t) => {
  const yahoo = mockYahooCharts(t, barTime + 60, chart, chart);
  assert.equal((await fetchStockQuote("IBIT"))?.price, 104);
  assert.equal(yahoo.requestCount(), 1);
});

test("no second request is made outside the premarket window or for other markets", async (t) => {
  const yahoo = mockYahooCharts(t, preEnd, previousSession, chart);
  assert.equal((await fetchStockQuote("IBIT"))?.price, 100);
  t.mock.timers.setTime((barTime + 60) * 1000);
  assert.equal((await fetchStockQuote("NSE:HDFCAMC"))?.price, 100);
  assert.deepEqual(yahoo.windows, []);
});

test("the regular quote is kept when the premarket request fails or has no trades", async (t) => {
  await t.test("fails", async (t) => {
    const yahoo = mockYahooCharts(t, barTime + 60, previousSession, null);
    const quote = await fetchStockQuote("IBIT");
    assert.equal(yahoo.windows.length, 1);
    assert.equal(quote?.price, 100);
    assert.equal(quote?.priceSession, undefined);
  });
  await t.test("no trades", async (t) => {
    const yahoo = mockYahooCharts(t, barTime + 60, previousSession, { meta: chart.meta });
    const quote = await fetchStockQuote("IBIT");
    assert.equal(yahoo.windows.length, 1);
    assert.equal(quote?.price, 100);
    assert.equal(quote?.priceSession, undefined);
  });
});
