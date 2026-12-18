export const BENCHMARKS = [
  { id: "sp500", name: "S&P 500" },
  { id: "nasdaq100", name: "Nasdaq 100" },
  { id: "nifty50", name: "Nifty 50" },
] as const;

export type BenchmarkId = (typeof BENCHMARKS)[number]["id"];

export function isBenchmarkId(value: unknown): value is BenchmarkId {
  return BENCHMARKS.some(({ id }) => id === value);
}

export function getBenchmarkName(id: BenchmarkId) {
  return BENCHMARKS.find((benchmark) => benchmark.id === id)?.name ?? id;
}
