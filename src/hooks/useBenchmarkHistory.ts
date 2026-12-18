"use client";

import { useEffect, useState } from "react";
import type { BenchmarkPoint } from "@/lib/benchmark-performance";
import { getBenchmarkName, type BenchmarkId } from "@/lib/benchmarks";

const NO_POINTS: BenchmarkPoint[] = [];

/** Loads an index's closes, dividends included. Picking the index again after an error retries. */
export function useBenchmarkHistory(
  benchmark: BenchmarkId | null,
  startDate: string | undefined,
  endDate: string | undefined
) {
  const [loaded, setLoaded] = useState<Record<string, BenchmarkPoint[]>>({});
  const [failedKey, setFailedKey] = useState("");
  const query =
    benchmark && startDate && endDate
      ? new URLSearchParams({ index: benchmark, start: startDate, end: endDate }).toString()
      : "";
  const points = loaded[query];
  const needsLoad = Boolean(query) && !points;

  useEffect(() => {
    if (!needsLoad) return;

    const controller = new AbortController();
    fetch(`/api/prices/benchmark?${query}`, { signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json()) as {
          success?: boolean;
          data?: { points?: BenchmarkPoint[] };
        };
        const nextPoints = result.data?.points;
        if (!response.ok || !result.success || !Array.isArray(nextPoints)) {
          throw new Error("Benchmark unavailable");
        }
        setLoaded((current) => ({ ...current, [query]: nextPoints }));
        setFailedKey("");
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailedKey(query);
      });

    return () => controller.abort();
  }, [needsLoad, query]);

  const failed = needsLoad && failedKey === query;
  return {
    points: points ?? NO_POINTS,
    error:
      failed && benchmark ? `${getBenchmarkName(benchmark)} data is temporarily unavailable` : null,
    loading: needsLoad && !failed,
  };
}
