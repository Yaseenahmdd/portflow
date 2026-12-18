"use client";

import { useEffect, useState } from "react";
import type { Headline } from "@/lib/api/yahoo-news";
import type { Holding } from "@/lib/constants";
import type { HistoricalPricePoint } from "@/lib/historical-portfolio";

// Keeps results while moving between holdings in one visit.
const historyCache = new Map<string, HistoricalPricePoint[]>();
const newsCache = new Map<string, Headline[]>();

function useCachedRequest<T>(
  cache: Map<string, T>,
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>
) {
  const [settled, setSettled] = useState<{ key: string; data: T | null } | null>(null);

  useEffect(() => {
    if (!key || cache.has(key)) return;
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => {
        cache.set(key, data);
        setSettled({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSettled({ key, data: null });
      });
    return () => controller.abort();
    // The key identifies the request; prices refreshing on the holding must not repeat it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cache, key]);

  const data = key ? cache.get(key) ?? null : null;
  const failed = !data && settled?.key === key && key !== null;
  return { data, failed, loading: Boolean(key) && !data && !failed };
}

export function useHoldingPriceHistory(holding: Holding, startDate: string) {
  const key = [holding.id, holding.ticker, holding.schemeCode, holding.priceSource, startDate].join("|");
  return useCachedRequest(historyCache, key, async (signal) => {
    const response = await fetch("/api/holdings/history", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ holding, start: startDate }),
      signal,
    });
    const body = await response.json();
    if (!response.ok || !body?.success) throw new Error("Price history unavailable");
    return body.data.points as HistoricalPricePoint[];
  });
}

export function useHoldingNews(symbol: string | null) {
  return useCachedRequest(newsCache, symbol, async (signal) => {
    const response = await fetch(`/api/holdings/news?symbol=${encodeURIComponent(symbol ?? "")}`, { signal });
    const body = await response.json();
    if (!response.ok || !body?.success) throw new Error("News unavailable");
    return body.data.headlines as Headline[];
  });
}
