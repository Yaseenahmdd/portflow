"use client";

import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { useId, useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/shell/icons";
import { MASK, signedAmount, signedPercent, amount, toneClass } from "./format";

export interface ReturnBreakdownValues {
  unrealized: number;
  realized: number;
  dividends: number;
  fees: number;
  reviewCount: number;
}

interface Props {
  currency: "AED" | "USD";
  value: number;
  invested: number;
  totalReturn: number;
  totalReturnPercent: number;
  breakdown: ReturnBreakdownValues;
  todayChange: number | null;
  todayChangePercent: number | null;
  history: { value: number }[];
  periodLabel: string;
  updatedLabel: string | null;
  isAmountsVisible: boolean;
  /** Fills in past days from market prices when there is no history yet. */
  onBuildHistory?: () => Promise<string>;
  /** Set when saved days exist but the performance start hides them. */
  performanceStartLabel?: string | null;
}

/** Shown instead of the sparkline until there are two days to draw. */
function HistoryEmpty({ onBuild, startsLabel }: { onBuild?: () => Promise<string>; startsLabel?: string | null }) {
  // After a build that still leaves under two days, say what came back
  // instead of silently showing the same empty state again.
  const [state, setState] = useState<{ busy: boolean; note: string | null }>({ busy: false, note: null });
  const build = async () => {
    if (!onBuild) return;
    setState({ busy: true, note: null });
    try {
      const summary = await onBuild();
      setState({ busy: false, note: summary.split(". ")[0].replace(/\.$/, "") });
    } catch (error) {
      setState({ busy: false, note: error instanceof Error ? error.message : "Couldn't build history" });
    }
  };
  if (startsLabel) {
    return (
      <Link
        href="/dashboard/settings"
        className="app-press mt-3 flex min-h-[78px] flex-col items-center justify-center gap-1 rounded-xl bg-bg-secondary px-4 py-3 text-center dark:bg-bg-elevated"
      >
        <span className="text-[13px] text-text-secondary">Performance starts {startsLabel}</span>
        <span className="text-[15px] font-semibold text-accent">Change ›</span>
      </Link>
    );
  }
  return (
    <div className="mt-3 flex min-h-[78px] flex-col items-center justify-center gap-1.5 rounded-xl bg-bg-secondary px-4 py-3 text-center dark:bg-bg-elevated">
      <p className="text-[13px] text-text-secondary" role="status">
        {state.busy ? "Fetching past prices…" : state.note ?? "No history yet"}
      </p>
      {onBuild ? (
        <button
          type="button"
          onClick={() => { void build(); }}
          disabled={state.busy}
          className="app-press text-[15px] font-semibold text-accent disabled:opacity-50"
        >
          {state.busy ? "Building…" : "Build from market prices"}
        </button>
      ) : null}
    </div>
  );
}

function Sparkline({ values, rising }: { values: number[]; rising: boolean }) {
  const gradientId = useId();
  if (values.length < 2) {
    return <div className="grid h-[60px] place-items-center text-[13px] text-text-muted">History builds up day by day</div>;
  }
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const points = values.map((value, index) => [
    (index / (values.length - 1)) * 100,
    56 - ((value - min) / range) * 50,
  ]);
  const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const stroke = rising ? "var(--color-accent-gain)" : "var(--color-accent-loss)";
  const [lastX, lastY] = points[points.length - 1];

  return (
    <div className="relative h-[60px]">
      <svg viewBox="0 0 100 60" preserveAspectRatio="none" className="block h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={stroke} stopOpacity="0.22" />
            <stop offset="1" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L100 60 L0 60 Z`} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" stroke={stroke} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <span
        className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ left: `${lastX}%`, top: `${(lastY / 60) * 100}%`, background: stroke }}
        aria-hidden="true"
      />
    </div>
  );
}

export default function NetWorthCard({
  currency,
  value,
  invested,
  totalReturn,
  totalReturnPercent,
  breakdown,
  todayChange,
  todayChangePercent,
  history,
  periodLabel,
  updatedLabel,
  isAmountsVisible,
  onBuildHistory,
  performanceStartLabel,
}: Props) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const integer = Math.trunc(value);
  const fraction = Math.round(Math.abs(value - integer) * 100) % 100;
  const values = history.map((point) => point.value).filter(Number.isFinite);
  const rising = values.length > 1 ? values[values.length - 1] >= values[0] : true;
  const todayUp = (todayChange ?? 0) >= 0;

  const toggleAmounts = () => {
    window.dispatchEvent(new CustomEvent("portflow:toggle-visibility", { detail: { visible: !isAmountsVisible } }));
  };

  return (
    <section aria-label={`Net worth in ${currency}`} className="e-card h-full min-w-0 p-[18px] pb-4 [container-type:inline-size]">
      <div className="flex items-center justify-between gap-3 whitespace-nowrap text-[13px] font-medium text-text-secondary">
        <span className="truncate">Net worth</span>
        <span className="flex min-w-0 items-center gap-1">
          {updatedLabel ? <span className="truncate text-text-muted">{updatedLabel}</span> : null}
          <button
            type="button"
            onClick={toggleAmounts}
            className="app-press -my-2 -mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-full text-text-secondary hover:text-text-primary lg:hidden"
            aria-label={isAmountsVisible ? "Hide values" : "Show values"}
          >
            {isAmountsVisible ? <EyeIcon className="h-[18px] w-[18px]" /> : <EyeOffIcon className="h-[18px] w-[18px]" />}
          </button>
        </span>
      </div>

      <div className="mt-1 whitespace-nowrap text-[min(40px,11.5cqi)] font-extrabold leading-[1.15] tracking-[-0.04em] tabular-nums text-text-primary">
        {isAmountsVisible ? (
          <>
            <NumberFlow value={integer} format={{ maximumFractionDigits: 0 }} willChange />
            <span className="text-[0.65em] text-text-muted">.{String(fraction).padStart(2, "0")}</span>
          </>
        ) : (
          <span aria-label="Hidden">••••••</span>
        )}
      </div>

      <div className="mt-1.5 flex items-center gap-2">
        {todayChange === null ? (
          <span className="text-[14px] text-text-muted">Refresh prices to see today&rsquo;s move</span>
        ) : (
          <>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-[11px] py-[5px] text-[14px] font-bold tabular-nums ${
                todayUp ? "bg-accent-gain-bg text-accent-gain" : "bg-accent-loss-bg text-accent-loss"
              }`}
            >
              <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" className={todayUp ? "" : "rotate-180"}>
                <path d="M5 1l4 7H1z" fill="currentColor" />
              </svg>
              {isAmountsVisible ? amount(Math.abs(todayChange)) : MASK}
              {todayChangePercent !== null ? ` · ${Math.abs(todayChangePercent).toFixed(2)}%` : ""}
            </span>
            <span className="text-[14px] text-text-secondary">today</span>
          </>
        )}
      </div>

      {values.length < 2 ? (
        <HistoryEmpty onBuild={onBuildHistory} startsLabel={performanceStartLabel} />
      ) : (
        <Link href="/dashboard/history" className="mt-3 block rounded-xl" aria-label={`${periodLabel} performance. Open history`}>
          <Sparkline values={values} rising={rising} />
          <div className="mt-1 flex justify-between text-[12px] text-text-secondary">
            <span>{periodLabel}</span>
            <span aria-hidden="true">›</span>
          </div>
        </Link>
      )}

      <div className="mt-3 grid grid-cols-3 border-t border-border-subtle pt-3 tabular-nums">
        <button
          type="button"
          onClick={() => setBreakdownOpen((open) => !open)}
          aria-expanded={breakdownOpen}
          className="text-left"
        >
          <div className="text-[12px] text-text-secondary">Total return ▾</div>
          <div className={`mt-0.5 text-[16px] font-bold ${toneClass(totalReturn)}`}>{signedAmount(totalReturn, isAmountsVisible)}</div>
        </button>
        <div>
          <div className="text-[12px] text-text-secondary">Return %</div>
          <div className={`mt-0.5 text-[16px] font-bold ${toneClass(totalReturnPercent)}`}>{signedPercent(totalReturnPercent, 1)}</div>
        </div>
        <div>
          <div className="text-[12px] text-text-secondary">Invested</div>
          <div className="mt-0.5 text-[16px] font-bold text-text-primary">{amount(invested, isAmountsVisible)}</div>
        </div>
      </div>

      {breakdownOpen ? (
        <div className="mt-3 space-y-1.5 rounded-2xl bg-bg-elevated px-3.5 py-3 text-[13px] tabular-nums">
          {[
            ["Unrealized", breakdown.unrealized],
            ["Realized", breakdown.realized],
            ["Dividends", breakdown.dividends],
            ["Fees", -breakdown.fees],
          ].map(([label, rowValue]) => (
            <div key={label as string} className="flex justify-between gap-4">
              <span className="text-text-secondary">{label}</span>
              <span className={`font-semibold ${toneClass(rowValue as number)}`}>{signedAmount(rowValue as number, isAmountsVisible)}</span>
            </div>
          ))}
          {breakdown.reviewCount > 0 ? (
            <Link href="/dashboard/transactions" className="block pt-1 text-[12px] text-accent-loss">
              {breakdown.reviewCount} Activity entr{breakdown.reviewCount === 1 ? "y needs" : "ies need"} review, so realized P/L may be off.
            </Link>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
