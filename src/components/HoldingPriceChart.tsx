"use client";

import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import MeasuredChart from "@/components/MeasuredChart";
import type { Currency } from "@/lib/constants";
import { toneClass } from "@/lib/earnings";
import { tap } from "@/lib/haptics";
import type { HoldingPricePoint } from "@/lib/holding-performance";
import { addDays } from "@/lib/mcp/periods";
import { HISTORY_RANGES, type HistoryRange } from "@/lib/portfolio-analytics";
import { compactNumber, formatMoney } from "@/lib/utils";

const RANGE_DAYS: Partial<Record<HistoryRange, number>> = { "1W": 7, "1M": 30, "3M": 91, "1Y": 365 };

function getRangePoints(points: HoldingPricePoint[], range: HistoryRange) {
  const last = points.at(-1)?.date;
  if (!last || range === "ALL") return points;
  const days = RANGE_DAYS[range];
  const start = days ? addDays(last, -days) : `${last.slice(0, 4)}-01-01`;
  return points.filter(({ date }) => date >= start);
}

function formatDate(date: string, withYear: boolean) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "2-digit" } : {}),
  });
}

function formatQuantity(quantity: number) {
  return quantity.toLocaleString("en-US", { maximumFractionDigits: quantity < 1 ? 7 : 4 });
}

function TradeIcon({ type }: { type: "buy" | "sell" }) {
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
      {type === "buy" ? (
        <path d="M6 1 11 11H1Z" fill="var(--color-accent-gain)" />
      ) : (
        <path d="M6 11 1 1h10Z" fill="var(--color-accent-loss)" />
      )}
    </svg>
  );
}

/** Buys point up from below the line, sells point down from above it. */
function renderTradeMarks({ cx, cy, index, payload }: {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: HoldingPricePoint;
}) {
  if (cx === undefined || cy === undefined || !payload || (!payload.bought && !payload.sold)) {
    return <g key={index} />;
  }
  const style = { stroke: "var(--color-bg-card)", strokeWidth: 1.5 };
  return (
    <g key={index}>
      {payload.bought ? (
        <path d={`M${cx} ${cy + 3}l6 11h-12Z`} fill="var(--color-accent-gain)" {...style} />
      ) : null}
      {payload.sold ? (
        <path d={`M${cx} ${cy - 3}l-6 -11h12Z`} fill="var(--color-accent-loss)" {...style} />
      ) : null}
    </g>
  );
}

function PriceTooltip({ active, payload, currency }: {
  active?: boolean;
  payload?: Array<{ payload?: HoldingPricePoint }>;
  currency: Currency;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-xl border border-border-default bg-bg-card px-3 py-2.5 text-xs text-text-primary shadow-lg">
      <div className="text-text-secondary">{formatDate(point.date, true)}</div>
      <div className="mt-1 font-mono font-semibold">{formatMoney(point.price, currency)}</div>
      {point.bought ? <div className="mt-1 text-accent-gain">Bought {formatQuantity(point.bought)}</div> : null}
      {point.sold ? <div className="mt-1 text-accent-loss">Sold {formatQuantity(point.sold)}</div> : null}
    </div>
  );
}

export default function HoldingPriceChart({ points, averagePrice, currency, loading }: {
  points: HoldingPricePoint[];
  averagePrice: number;
  currency: Currency;
  loading: boolean;
}) {
  const [range, setRange] = useState<HistoryRange>("1Y");
  const visible = useMemo(() => getRangePoints(points, range), [points, range]);
  const { domain, showAverage } = useMemo(() => {
    const prices = visible.map(({ price }) => price);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    const spread = high - low || high * 0.02;
    // A far-off average would flatten the line, so it only shows when it is near the visible prices.
    const near = averagePrice > 0 && averagePrice > low - spread && averagePrice < high + spread;
    const bottom = near ? Math.min(low, averagePrice) : low;
    const top = near ? Math.max(high, averagePrice) : high;
    const padding = (top - bottom || spread) * 0.12;
    return { domain: [Math.max(0, bottom - padding), top + padding], showAverage: near };
  }, [averagePrice, visible]);

  const first = visible[0];
  const last = visible.at(-1);
  const hasChart = visible.length > 1 && first && last;
  const change = hasChart ? (last.price / first.price - 1) * 100 : null;
  const withYear = Boolean(hasChart && first.date.slice(0, 4) !== last.date.slice(0, 4));
  const ticks = hasChart ? [first.date, visible[Math.floor((visible.length - 1) / 2)].date, last.date] : [];
  const rangeName = HISTORY_RANGES.find(({ label }) => label === range)?.name ?? range;

  return (
    <section className="dashboard-card rounded-xl border border-border-default bg-bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight text-text-primary">Price</h2>
          <p className="mt-0.5 text-xs text-text-muted">
            {change === null ? rangeName : (
              <>
                <span className={`font-mono font-semibold ${toneClass(change)}`}>
                  {change > 0 ? "+" : ""}{change.toFixed(2)}%
                </span>{" "}
                {rangeName}
              </>
            )}
          </p>
        </div>
        <div className="flex w-full items-center gap-0.5 sm:w-auto" role="group" aria-label="Select price period">
          {HISTORY_RANGES.map(({ label, name }) => (
            <button
              key={label}
              type="button"
              title={name}
              aria-pressed={range === label}
              onClick={() => {
                tap();
                setRange(label);
              }}
              className={`min-h-11 flex-1 rounded-lg px-2 text-xs font-medium transition sm:min-h-9 sm:flex-none sm:px-3 ${
                range === label ? "bg-bg-elevated text-text-primary" : "text-text-muted hover:text-text-primary"
              }`}
            >
              {label === "ALL" ? "All" : label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 h-[240px] w-full min-w-0 sm:h-[300px]" data-dashboard-swipe-lock="true">
        {loading ? (
          <div className="skeleton h-full rounded-xl" />
        ) : hasChart ? (
          <MeasuredChart className="h-full w-full min-w-0">
            {({ width, height }) => (
              <ComposedChart
                width={width}
                height={height}
                data={visible}
                accessibilityLayer={false}
                margin={{ top: 12, right: 34, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="holding-price-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-accent-violet)" stopOpacity={0.16} />
                    <stop offset="100%" stopColor="var(--color-accent-violet)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
                <XAxis
                  dataKey="date"
                  ticks={ticks}
                  interval={0}
                  tickFormatter={(date) => formatDate(String(date), withYear)}
                  tick={{ fill: "var(--color-text-muted)", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  tickMargin={10}
                />
                <YAxis
                  domain={domain}
                  tickCount={4}
                  width={52}
                  tickFormatter={(value) =>
                    Number(value) >= 10_000
                      ? compactNumber(Number(value))
                      : Number(value).toFixed(domain[1] - domain[0] < 5 ? 2 : 0)
                  }
                  tick={{ fill: "var(--color-text-muted)", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ stroke: "var(--color-border-default)" }}
                  content={<PriceTooltip currency={currency} />}
                />
                {showAverage ? (
                  <ReferenceLine y={averagePrice} stroke="var(--color-accent-amber)" strokeDasharray="6 4" />
                ) : null}
                <Area type="linear" dataKey="price" fill="url(#holding-price-fill)" stroke="none" isAnimationActive={false} activeDot={false} />
                <Line
                  type="linear"
                  dataKey="price"
                  stroke="var(--color-accent-violet)"
                  strokeWidth={2}
                  dot={renderTradeMarks}
                  activeDot={{ r: 4 }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            )}
          </MeasuredChart>
        ) : (
          <div className="flex h-full items-center justify-center rounded-xl bg-bg-elevated px-6 text-center text-sm text-text-muted">
            {points.length ? `Not enough prices for ${rangeName.toLowerCase()}.` : "No price history available for this holding."}
          </div>
        )}
      </div>

      {hasChart && !loading ? (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-text-secondary">
          {visible.some(({ bought }) => bought) ? <span className="inline-flex items-center gap-1.5"><TradeIcon type="buy" />Bought</span> : null}
          {visible.some(({ sold }) => sold) ? <span className="inline-flex items-center gap-1.5"><TradeIcon type="sell" />Sold</span> : null}
          {showAverage ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-accent-amber" aria-hidden="true" />
              Average price {formatMoney(averagePrice, currency)}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
