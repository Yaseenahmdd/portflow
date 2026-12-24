/**
 * Yahoo Finance API helper for Indian and US stocks/ETFs.
 * Replaces Alpha Vantage due to 25 requests/day limit.
 * No API key required.
 */

import { isHongKongTicker, isLondonTicker } from "@/lib/constants";

export interface StockQuote {
  symbol: string;
  price: number;
  previousClose: number;
  changePercent: string;
  priceSession?: "pre-market";
  priceAsOf?: string;
  name?: string;
}

const REQUEST_TIMEOUT_MS = 8_000;
const HKD_PER_USD_PEG = 7.8;

const YAHOO_SYMBOL_ALIASES: Record<string, string> = {
  MAM150ETF: "MIDCAPETF",
};

function toYahooSymbol(symbol: string) {
  const normalizedSymbol = symbol.replace("NSE:", "");
  const yahooSymbol = YAHOO_SYMBOL_ALIASES[normalizedSymbol] || normalizedSymbol;
  return symbol.startsWith("NSE:") ? `${yahooSymbol}.NS` : yahooSymbol;
}

interface YahooChartResult {
  meta?: {
    currency?: string;
    regularMarketPrice?: number;
    regularMarketTime?: number;
    longName?: string;
    shortName?: string;
    chartPreviousClose?: number;
    previousClose?: number;
    currentTradingPeriod?: { pre?: { start?: number; end?: number } };
  };
  timestamp?: number[];
  indicators?: { quote?: Array<{ close?: Array<number | null> }> };
}

function isUsListing(symbol: string) {
  return !symbol.startsWith("NSE:") && !isHongKongTicker(symbol) && !isLondonTicker(symbol);
}

function getOpenPreMarket(result: YahooChartResult, symbol: string, nowSeconds: number) {
  const pre = result.meta?.currentTradingPeriod?.pre;
  if (!isUsListing(symbol) || !pre?.start || !pre.end) return null;
  return nowSeconds >= pre.start && nowSeconds < pre.end ? { start: pre.start } : null;
}

export function selectYahooQuote(result: YahooChartResult, symbol: string, nowSeconds = Math.floor(Date.now() / 1000)): StockQuote | null {
  const meta = result.meta;
  if (!meta) return null;
  // Holdings are stored in USD, and London lines also trade in GBP or pence.
  if (isLondonTicker(symbol) && meta.currency !== "USD") return null;

  let previousClose = meta.chartPreviousClose ?? meta.previousClose ?? 0;
  const pre = getOpenPreMarket(result, symbol, nowSeconds);
  let price = meta.regularMarketPrice;
  let priceSession: StockQuote["priceSession"];
  let priceAsOf = meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : undefined;

  if (pre) {
    const closes = result.indicators?.quote?.[0]?.close ?? [];
    const timestamps = result.timestamp ?? [];
    for (let index = timestamps.length - 1; index >= 0; index -= 1) {
      const timestamp = timestamps[index];
      const close = closes[index];
      if (timestamp >= pre.start && timestamp <= nowSeconds && typeof close === "number" && Number.isFinite(close) && close > 0) {
        // Until the regular session opens, Yahoo's chartPreviousClose still
        // refers to the session before the last one, so the last regular
        // close is the baseline for the pre-market move.
        const lastRegularClose = meta.regularMarketPrice;
        if (
          meta.regularMarketTime &&
          meta.regularMarketTime < pre.start &&
          typeof lastRegularClose === "number" &&
          Number.isFinite(lastRegularClose) &&
          lastRegularClose > 0
        ) {
          previousClose = lastRegularClose;
        }
        price = close;
        priceSession = "pre-market";
        priceAsOf = new Date(timestamp * 1000).toISOString();
        break;
      }
    }
  }

  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return null;

  return {
    symbol: symbol.replace("NSE:", ""),
    price,
    previousClose,
    changePercent: previousClose > 0 ? `${(((price - previousClose) / previousClose) * 100).toFixed(2)}%` : "0.00%",
    priceSession,
    priceAsOf,
    ...(meta.longName || meta.shortName ? { name: meta.longName || meta.shortName } : {}),
  };
}

async function fetchHkdToUsdRate(): Promise<number> {
  try {
    const res = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/HKDUSD=X?interval=1d&range=1d", {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
    });
    const rate = (await res.json())?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) return rate;
  } catch {
    // fall through to the peg
  }
  return 1 / HKD_PER_USD_PEG;
}

async function fetchYahooChart(symbol: string, query: string): Promise<YahooChartResult> {
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${toYahooSymbol(symbol)}?${query}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });

  if (!res.ok) {
    throw new Error(`Yahoo Finance error: ${res.status}`);
  }

  return (await res.json())?.chart?.result?.[0] ?? {};
}

/**
 * Yahoo's range=1d can keep returning the previous session until the market
 * opens, so ask for today's pre-market window by its start and end times.
 */
async function fetchPreMarketQuote(symbol: string, preStart: number, nowSeconds: number): Promise<StockQuote | null> {
  try {
    const query = `interval=1m&period1=${preStart}&period2=${nowSeconds + 60}&includePrePost=true`;
    const quote = selectYahooQuote(await fetchYahooChart(symbol, query), symbol, nowSeconds);
    return quote?.priceSession === "pre-market" ? quote : null;
  } catch (err) {
    console.error(`Yahoo Finance: failed to fetch pre-market ${symbol}:`, err);
    return null;
  }
}

export async function fetchStockQuote(symbol: string): Promise<StockQuote | null> {
  try {
    const result = await fetchYahooChart(
      symbol,
      isUsListing(symbol) ? "interval=1m&range=1d&includePrePost=true" : "interval=1d&range=1d"
    );
    const nowSeconds = Math.floor(Date.now() / 1000);
    const quote = selectYahooQuote(result, symbol, nowSeconds);
    const pre = getOpenPreMarket(result, symbol, nowSeconds);
    if (pre && quote?.priceSession !== "pre-market") {
      return (await fetchPreMarketQuote(symbol, pre.start, nowSeconds)) ?? quote;
    }
    if (quote && isHongKongTicker(symbol)) {
      // Holdings are stored in USD, so convert the HKD quote.
      const rate = await fetchHkdToUsdRate();
      return { ...quote, price: quote.price * rate, previousClose: quote.previousClose * rate };
    }
    return quote;
  } catch (err) {
    console.error(`Yahoo Finance: failed to fetch ${symbol}:`, err);
    return null;
  }
}

/**
 * Fetch multiple stock/ETF quotes from Yahoo Finance without an API key.
 */
export async function fetchAlphaVantageMultiple(
  symbols: string[]
): Promise<Record<string, StockQuote>> {
  const results: Record<string, StockQuote> = {};

  const promises = symbols.map(async (symbol) => {
    const quote = await fetchStockQuote(symbol);
    if (quote) {
      results[symbol.replace("NSE:", "")] = quote;
    }
  });

  await Promise.all(promises);
  return results;
}
