export interface BenchmarkPoint {
  date: string;
  price: number;
}

/** Compound the index from the same opening close as TWR, without simulated trades. */
export function indexReturnsOnDates(points: BenchmarkPoint[], dates: string[]) {
  const prices = points.filter(p => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  let cursor = -1;
  let opening: number | undefined;
  return dates.map((date, index) => {
    while (cursor + 1 < prices.length && prices[cursor + 1].date <= date) cursor++;
    const quote = prices[cursor];
    if (!quote || Date.parse(date) - Date.parse(quote.date) > 7 * 86_400_000) return null;
    if (index === 0) opening = quote.price;
    return opening ? (quote.price / opening - 1) * 100 : null;
  });
}

export interface BenchmarkPerformance {
  returnPercent: number;
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
}

export function getBenchmarkPerformance(
  points: BenchmarkPoint[],
  startDate: string | null | undefined,
  endDate: string | null | undefined
): BenchmarkPerformance | null {
  if (!startDate || !endDate || startDate > endDate) return null;

  const validPoints = points
    .filter(
      (point) =>
        /^\d{4}-\d{2}-\d{2}$/.test(point.date) &&
        Number.isFinite(point.price) &&
        point.price > 0 &&
        point.date <= endDate
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  if (!validPoints.length) return null;

  const pointBeforeOrOnStart = validPoints.filter((point) => point.date <= startDate).at(-1);
  const firstPointInRange = validPoints.find((point) => point.date >= startDate);
  const first = pointBeforeOrOnStart || firstPointInRange;
  const latest = validPoints.at(-1);

  if (!first || !latest || first.date >= latest.date) return null;

  const returnPercent = ((latest.price - first.price) / first.price) * 100;
  if (!Number.isFinite(returnPercent)) return null;

  return {
    returnPercent,
    startDate: first.date,
    endDate: latest.date,
    startPrice: first.price,
    endPrice: latest.price,
  };
}
