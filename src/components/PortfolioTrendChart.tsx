"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import MeasuredChart from "@/components/MeasuredChart";
import { BENCHMARKS, getBenchmarkName, type BenchmarkId } from "@/lib/benchmarks";
import { tap } from "@/lib/haptics";
import { compactNumber, formatMoney, formatOrMask } from "@/lib/utils";

interface ChartPoint {
  date: string;
  invested: number | null;
  value: number | null;
  performance: number | null;
  performanceGain: number | null;
  benchmark?: number | null;
  benchmarkGain?: number | null;
}

export interface ChartBenchmark {
  selected: BenchmarkId | null;
  onSelect: (benchmark: BenchmarkId | null) => void;
  loading: boolean;
  error: string | null;
  note?: string;
}

type ChartView = "performance" | "value" | "twr";
type DisplayCurrency = "AED" | "USD";

interface Props {
  chartData: ChartPoint[];
  weighted: {
    period: import("@/lib/weighted-returns").WeightedReturns;
    index: (number | null)[];
  };
  weightedSummary: ReactNode;
  isAmountsVisible: boolean;
  subtitle?: string;
  minimumDataPoints?: number;
  emptyMessage?: string;
  headerAction?: ReactNode;
  benchmark?: ChartBenchmark;
  displayCurrency: DisplayCurrency;
}

function formatSnapshotLabel(snapshotDate: string) {
  return new Date(`${snapshotDate}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatSnapshotTooltipLabel(snapshotDate: string) {
  return new Date(`${snapshotDate}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Round axis steps covering every value. Returns always include zero. */
function getAxis(points: ChartPoint[], view: ChartView) {
  const isValue = view === "value";
  const values = points
    .flatMap((point) => (isValue ? [point.invested, point.value] : [point.performance, point.benchmark, 0]))
    .filter((value): value is number => value != null);
  const low = values.length ? Math.min(...values) : 0;
  const high = values.length ? Math.max(...values) : 0;
  const roughStep = Math.max((high - low) / 4, isValue ? Math.max(high * 0.01, 1) : 0.1);
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = ([1, 2, 5, 10].find((multiple) => multiple * magnitude >= roughStep * 0.999) ?? 10) * magnitude;
  const first = Math.floor(low / step);
  const last = Math.max(Math.ceil(high / step), first + 1);
  return {
    ticks: Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toFixed(4))),
    decimals: step < 0.999 ? 1 : 0,
  };
}

/** The last date ends at the chart's edge instead of being cut off by it. */
function DateTick({ x, y, payload, lastDate, fill }: {
  x?: number | string;
  y?: number | string;
  payload?: { value: string };
  lastDate?: string;
  fill: string;
}) {
  if (!payload) return null;
  return (
    <text x={x} y={y} dy="0.71em" textAnchor={payload.value === lastDate ? "end" : "middle"} fill={fill} fontSize={12}>
      {formatSnapshotLabel(payload.value)}
    </text>
  );
}

function formatSignedMoney(value: number, currency: string, isVisible: boolean) {
  if (!isVisible) {
    const sign = value > 0 ? "+" : value < 0 ? "-" : "";
    return `${sign}${formatOrMask(Math.abs(value), currency, false)}`;
  }

  const formatted = formatMoney(Math.abs(value), currency);
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

function formatSignedPercent(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function toneClass(value: number) {
  return value > 0 ? "text-accent-gain" : value < 0 ? "text-accent-loss" : "text-text-primary";
}

function BenchmarkPicker({ selected, onSelect }: Pick<ChartBenchmark, "selected" | "onSelect">) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  function placeMenu(menu: HTMLDivElement) {
    const trigger = triggerRef.current?.getBoundingClientRect();
    if (!trigger) return;
    const left = Math.min(trigger.left, document.documentElement.clientWidth - 176 - 16);
    menu.style.top = `${trigger.bottom + window.scrollY + 6}px`;
    menu.style.left = `${Math.max(16, left) + window.scrollX}px`;
  }

  return (
    <div
      className={`inline-flex shrink-0 items-center rounded-full border text-[13px] font-medium sm:static ${
        selected ? "border-accent-amber text-text-primary" : "border-border-default text-text-secondary"
      }`}
    >
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={menuId}
        onClick={tap}
        aria-label={selected ? `Benchmark: ${getBenchmarkName(selected)}. Change` : "Add a benchmark"}
        className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full hover:text-text-primary ${selected ? "pl-3 pr-1" : "px-3"}`}
      >
        {selected ? (
          getBenchmarkName(selected)
        ) : (
          <>
            <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M10 4v12M4 10h12" />
            </svg>
            Benchmark
          </>
        )}
      </button>
      {selected ? (
        <button
          type="button"
          aria-label="Remove benchmark"
          onClick={() => {
            tap();
            onSelect(null);
          }}
          className="inline-flex min-h-10 items-center rounded-full pl-1.5 pr-3 text-text-secondary hover:text-text-primary"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      ) : null}
      <div
        id={menuId}
        popover="auto"
        onBeforeToggle={(event) => { if (event.newState === "open") placeMenu(event.currentTarget); }}
        className="absolute inset-auto m-0 w-44 rounded-xl border border-border-default bg-bg-card p-1 text-text-primary shadow-lg"
      >
        {BENCHMARKS.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            popoverTarget={menuId}
            popoverTargetAction="hide"
            aria-pressed={selected === id}
            onClick={() => {
              tap();
              onSelect(id);
            }}
            className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-[13px] hover:bg-bg-elevated ${selected === id ? "font-semibold" : ""}`}
          >
            {name}
            {selected === id ? (
              <svg className="h-4 w-4 text-accent-amber" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m4 10.5 4 4 8-9" />
              </svg>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}

function BenchmarkSummary({
  name,
  point,
  currency,
  isAmountsVisible,
  note,
}: {
  name: string;
  point: ChartPoint;
  currency: DisplayCurrency;
  isAmountsVisible: boolean;
  note?: string;
}) {
  if (
    point.performance === null ||
    point.performanceGain === null ||
    point.benchmark == null ||
    point.benchmarkGain == null
  ) {
    return <p className="text-xs text-text-muted">Not enough history to compare this period.</p>;
  }

  const difference = point.performanceGain - point.benchmarkGain;
  const rows = [
    {
      label: "Your portfolio",
      swatch: "border-t-2 border-accent-violet",
      gain: point.performanceGain,
      percent: point.performance,
    },
    {
      label: `Same money in ${name}`,
      swatch: "border-t-2 border-dashed border-accent-amber",
      gain: point.benchmarkGain,
      percent: point.benchmark,
    },
  ];

  return (
    <div>
      <dl className="divide-y divide-border-subtle sm:grid sm:grid-cols-3 sm:gap-6 sm:divide-y-0">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 py-2.5 sm:block sm:py-0">
            <dt className="flex items-center gap-2 text-[13px] text-text-secondary">
              <span aria-hidden="true" className={`h-0 w-5 shrink-0 ${row.swatch}`} />
              {row.label}
            </dt>
            <dd className={`text-right font-mono tabular-nums sm:mt-1 sm:text-left ${toneClass(row.gain)}`}>
              <div className="text-sm font-semibold sm:text-base">
                {formatSignedMoney(row.gain, currency, isAmountsVisible)}
              </div>
              <div className="text-xs">{formatSignedPercent(row.percent)}</div>
            </dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-2.5 sm:block sm:py-0">
          <dt className="text-[13px] text-text-secondary">Difference</dt>
          <dd className={`text-right font-mono text-sm font-semibold tabular-nums sm:mt-1 sm:text-left sm:text-base ${toneClass(difference)}`}>
            {formatOrMask(Math.abs(difference), currency, isAmountsVisible)} {difference >= 0 ? "ahead" : "behind"}
          </dd>
        </div>
      </dl>
      {note ? <p className="mt-3 text-xs leading-5 text-text-muted">{note}</p> : null}
    </div>
  );
}

function CustomTooltip({
  active,
  payload,
  isAmountsVisible,
  isDarkMode,
  view,
  displayCurrency,
  benchmarkName,
}: {
  active?: boolean;
  payload?: Array<{
    value?: number;
    dataKey?: string;
    payload?: ChartPoint;
  }>;
  isAmountsVisible: boolean;
  isDarkMode: boolean;
  view: ChartView;
  displayCurrency: DisplayCurrency;
  benchmarkName: string;
}) {
  const pointDate = payload?.[0]?.payload?.date;

  if (!active || !payload?.length || !pointDate) {
    return null;
  }

  const point = payload[0]?.payload;
  const invested = Number(point?.invested ?? 0);
  const value = Number(point?.value ?? 0);
  const gainLoss = value - invested;
  const gainLossPercent = invested ? (gainLoss / invested) * 100 : 0;
  const gainLossPositive = gainLoss >= 0;
  const performance = point?.performance ?? 0;
  const performanceGain = point?.performanceGain ?? 0;
  const performancePositive = performanceGain >= 0;

  return (
    <div
      className="min-w-44 rounded-xl px-3 py-2.5 text-xs shadow-lg"
      style={{
        background: isDarkMode ? "var(--color-bg-elevated)" : "#ffffff",
        border: isDarkMode ? "1px solid var(--color-border-default)" : "1px solid #e2e8f0",
        color: isDarkMode ? "var(--color-text-primary)" : "#0f172a",
      }}
    >
      <div className="font-semibold">{formatSnapshotTooltipLabel(pointDate)}</div>
      <div className="mt-2 space-y-1.5">
        {view !== "value" ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-text-secondary">{view === "twr" ? "Portfolio TWR" : "Overall"}</span>
              <span className={toneClass(performance)}>
                {point?.performance == null ? "—" : formatSignedPercent(performance)}
              </span>
            </div>
            {view !== "twr" && <div className="flex items-center justify-between gap-4">
              <span className="text-text-secondary">Total return</span>
              <span className={performancePositive ? "text-accent-gain" : "text-accent-loss"}>
                {formatSignedMoney(performanceGain, displayCurrency, isAmountsVisible)}
              </span>
            </div>}
            {point?.benchmark != null ? (
              <div className="flex items-center justify-between gap-4">
                <span className="text-text-secondary">{benchmarkName}</span>
                <span className={toneClass(point.benchmark)}>{formatSignedPercent(point.benchmark)}</span>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-text-secondary">Portfolio</span>
              <span>{formatOrMask(value, displayCurrency, isAmountsVisible)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-text-secondary">Invested</span>
              <span>{formatOrMask(invested, displayCurrency, isAmountsVisible)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-text-secondary">Gain / Loss</span>
              <span className={gainLossPositive ? "text-accent-gain" : "text-accent-loss"}>
                {formatSignedMoney(gainLoss, displayCurrency, isAmountsVisible)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-text-secondary">Return</span>
              <span className={gainLossPositive ? "text-accent-gain" : "text-accent-loss"}>
                {formatSignedPercent(gainLossPercent)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PortfolioTrendChart({
  chartData: original,
  weighted,
  weightedSummary,
  isAmountsVisible,
  subtitle,
  minimumDataPoints = 1,
  emptyMessage = "No portfolio history yet.",
  headerAction,
  benchmark,
  displayCurrency,
}: Props) {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [requestedView, setView] = useState<ChartView>("performance");
  const showValueFallback = requestedView === "twr" &&
    original.length >= minimumDataPoints && weighted.period.twrPercent === null;
  const view = showValueFallback ? "value" : requestedView;
  const chartData = useMemo(() => view !== "twr" ? original : original.map((point, i) => ({
    ...point,
    performance: weighted.period.points[i]?.twrPercent ?? null,
    benchmark: weighted.index[i] ?? null,
  })), [original, view, weighted.period, weighted.index]);

  useEffect(() => {
    const root = document.documentElement;
    const updateTheme = () => setIsDarkMode(root.classList.contains("dark"));
    updateTheme();

    const handleThemeChange = (event: Event) => {
      const detail = (event as CustomEvent<{ dark: boolean }>).detail;
      if (detail && typeof detail.dark === "boolean") {
        setIsDarkMode(detail.dark);
      }
    };

    window.addEventListener("portflow:theme-change", handleThemeChange as EventListener);

    return () => {
      window.removeEventListener("portflow:theme-change", handleThemeChange as EventListener);
    };
  }, []);

  const xTicks = useMemo(() => {
    if (!chartData.length) {
      return undefined;
    }

    if (chartData.length <= 2) {
      return chartData.map((point) => point.date);
    }

    const leftLabel = chartData[0].date;
    const middleLabel = chartData[Math.floor((chartData.length - 1) / 2)].date;
    const rightLabel = chartData[chartData.length - 1].date;

    return [leftLabel, middleLabel, rightLabel];
  }, [chartData]);

  const axis = useMemo(() => getAxis(chartData, view), [chartData, view]);
  const axisTextColor = isDarkMode ? "var(--color-text-muted)" : "#64748b";
  const investedLineColor = isDarkMode ? "rgba(170,181,192,0.32)" : "rgba(67,81,99,0.32)";
  const valueLineColor = "var(--color-accent-violet)";
  const chartGridColor = isDarkMode ? "rgba(203, 213, 225, 0.08)" : "rgba(15, 23, 42, 0.05)";
  const showBenchmark = Boolean(benchmark?.selected) && view !== "value";
  const benchmarkName = benchmark?.selected ? getBenchmarkName(benchmark.selected) : "";
  const latestPoint = chartData[chartData.length - 1];
  const hasEnoughData =
    (view !== "twr" || weighted.period.twrPercent !== null) &&
    chartData.length >= minimumDataPoints &&
    chartData.some((point) => (point.value ?? 0) > 0 || (point.invested ?? 0) > 0);

  return (
    <section className="dashboard-card relative rounded-xl border border-border-default bg-bg-card p-4 sm:p-6">
      <div className="flex flex-col gap-1 sm:gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold tracking-tight text-text-primary">Portfolio performance</h2>
          {subtitle ? <p className="mt-1 text-xs text-text-muted sm:text-[13px]">{subtitle}</p> : null}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 sm:mt-4">
          <div
            className="-ml-2 inline-flex max-w-full flex-wrap items-center gap-0.5 sm:ml-0"
            role="tablist"
            aria-label="Select portfolio chart view"
          >
            {([
              ["twr", "TWR"],
              ["performance", "Overall"],
              ["value", "Value"],
            ] as const).map(([option, label]) => {
              const active = requestedView === option;

              return (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    tap();
                    setView(option);
                  }}
                  className={`relative h-11 whitespace-nowrap px-2 text-[13px] font-medium transition sm:px-3 ${
                    active
                      ? "text-text-primary after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-3.5 after:-translate-x-1/2 after:rounded-full after:bg-accent-violet"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {benchmark && requestedView !== "value" ? (
            <div className="sm:hidden">
              <BenchmarkPicker selected={benchmark.selected} onSelect={benchmark.onSelect} />
            </div>
          ) : null}
          </div>
        </div>
        <div className="flex min-w-0 flex-col items-end gap-2 lg:gap-4">
          {headerAction ? (
            <div className="w-full max-w-full overflow-x-auto sm:w-auto">{headerAction}</div>
          ) : null}
          {benchmark && requestedView !== "value" ? (
            <div className="hidden sm:block">
              <BenchmarkPicker selected={benchmark.selected} onSelect={benchmark.onSelect} />
            </div>
          ) : null}
        </div>
      </div>

      {requestedView === "twr" && <div className="mt-1 max-sm:[&>div]:border-t-0 sm:mt-4">{weightedSummary}</div>}
      {showValueFallback && hasEnoughData && (
        <p role="status" className="text-xs leading-5 text-text-secondary">
          TWR is unavailable for this range. The chart below shows portfolio value and invested capital.
        </p>
      )}
      <div className="mt-3 h-[250px] w-full min-h-0 min-w-0 sm:mt-5 sm:h-[280px]">
        {hasEnoughData ? (
          <MeasuredChart className="h-full w-full min-h-0 min-w-0">
            {({ width, height }) => (
            <ComposedChart
              width={width}
              height={height}
              data={chartData}
              accessibilityLayer={false}
              margin={{ top: 8, right: 6, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="portfolio-value-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={valueLineColor} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={valueLineColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={chartGridColor} vertical={false} />
              <XAxis
                dataKey="date"
                ticks={xTicks}
                tickFormatter={formatSnapshotLabel}
                tick={<DateTick lastDate={xTicks?.[xTicks.length - 1]} fill={axisTextColor} />}
                axisLine={false}
                tickLine={false}
                tickMargin={10}
                interval={0}
              />
              <YAxis
                domain={[axis.ticks[0], axis.ticks[axis.ticks.length - 1]]}
                ticks={axis.ticks}
                interval={0}
                tickFormatter={(value) =>
                  view !== "value"
                    ? `${Number(value).toFixed(axis.decimals)}%`
                    : isAmountsVisible
                      ? compactNumber(Number(value))
                      : "\u2022\u2022\u2022\u2022\u2022"
                }
                tick={{ fill: axisTextColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                width={width < 560 ? 44 : 60}
              />
              <Tooltip
                trigger="hover"
                cursor={{ stroke: "transparent", fill: "transparent" }}
                content={
                  <CustomTooltip
                    isAmountsVisible={isAmountsVisible}
                    isDarkMode={isDarkMode}
                    view={view}
                    displayCurrency={displayCurrency}
                    benchmarkName={benchmarkName}
                  />
                }
              />
              {view !== "value" ? (
                <>
                  <ReferenceLine y={0} stroke={investedLineColor} strokeDasharray="4 4" />
                  <Area
                    type="linear"
                    dataKey="performance"
                    fill="url(#portfolio-value-fill)"
                    stroke="none"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  {showBenchmark ? (
                    <Line
                      type="linear"
                      dataKey="benchmark"
                      name={benchmarkName}
                      stroke="var(--color-accent-amber)"
                      strokeWidth={2}
                      strokeDasharray="10 4"
                      dot={false}
                      activeDot={{ r: 5 }}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  ) : null}
                  <Line
                    type="linear"
                    dataKey="performance"
                    name="Performance"
                    stroke={valueLineColor}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              ) : (
                <>
                  <Area
                    type="linear"
                    dataKey="value"
                    fill="url(#portfolio-value-fill)"
                    stroke="none"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="stepAfter"
                    dataKey="invested"
                    name="Invested Amount"
                    stroke={investedLineColor}
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="linear"
                    dataKey="value"
                    name="Portfolio Value"
                    stroke={valueLineColor}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 5 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
            )}
          </MeasuredChart>
        ) : (
          <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-border-default bg-bg-elevated/60 px-6 text-center">
            <div className="w-full max-w-sm">
              <div className="flow-rail" style={{ "--flow-progress": "34%" } as React.CSSProperties} />
              <div className="mt-5 text-sm font-semibold text-text-primary">More history needed</div>
              <p className="mt-1.5 text-xs leading-5 text-text-muted">{emptyMessage}</p>
              <Link href="/dashboard/transactions" className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg border border-border-default bg-bg-card px-4 text-xs font-semibold text-text-secondary hover:text-text-primary">
                Open activity ledger
              </Link>
            </div>
          </div>
        )}
      </div>

      {showBenchmark && benchmark && hasEnoughData ? (
        <div className="mt-4 border-t border-border-subtle pt-2 sm:pt-4" aria-live="polite">
          {benchmark.loading || benchmark.error ? (
            <p className="py-2 text-xs text-text-muted">
              {benchmark.loading ? `Loading ${benchmarkName}…` : `${benchmark.error}. Remove it and add it again to retry.`}
            </p>
          ) : view === "twr" ? (
            <div className="flex flex-wrap items-center gap-4 py-1 text-xs text-text-secondary">
              <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-accent-violet" />Portfolio TWR</span>
              <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-accent-amber" />{benchmarkName}</span>
            </div>
          ) : (
            <BenchmarkSummary
              name={benchmarkName}
              point={latestPoint}
              currency={displayCurrency}
              isAmountsVisible={isAmountsVisible}
              note={benchmark.note}
            />
          )}
        </div>
      ) : (
      <div className={`mt-4 items-center gap-4 text-xs text-text-secondary ${view === "value" ? "flex" : "hidden sm:flex"}`}>
        {view !== "value" ? (
          <div className="inline-flex items-center gap-2">
            <span className="h-0 w-5 border-t-2" style={{ borderColor: valueLineColor }} />
            <span>{view === "twr" ? "Portfolio TWR" : "Overall"}</span>
          </div>
        ) : (
          <>
            <div className="inline-flex items-center gap-2">
              <span className="h-0 w-5 border-t-[1.5px] border-dashed" style={{ borderColor: investedLineColor }} />
              <span>Invested Amount</span>
            </div>
            <div className="inline-flex items-center gap-2">
              <span className="h-0 w-5 border-t-2" style={{ borderColor: valueLineColor }} />
              <span>Portfolio Value</span>
            </div>
          </>
        )}
      </div>
      )}
    </section>
  );
}
