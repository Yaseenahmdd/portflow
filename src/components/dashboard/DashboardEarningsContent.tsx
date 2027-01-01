"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import AssetLogo from "@/components/AssetLogo";
import EarningsDetailView from "@/components/dashboard/EarningsDetailView";
import { ResultChips } from "@/components/dashboard/EarningsResultSummary";
import { useEarningsRows } from "@/hooks/useHoldingsEarnings";
import type { ComputedHolding } from "@/lib/constants";
import {
  daysUntil,
  formatDaysUntil,
  formatEarningsDate,
  formatSignedPercent,
  getLatestReport,
  getReportedTimeline,
  localToday,
  summarizeReported,
  toneClass,
  type EarningsRow,
} from "@/lib/earnings";

type EarningsView = "upcoming" | "reported";

const GROUPS = [
  { label: "Next 7 days", maxDays: 7 },
  { label: "Next 30 days", maxDays: 30 },
  { label: "Later", maxDays: Infinity },
];

const STALE_SNAPSHOT_MS = 48 * 60 * 60 * 1000;

function isStaleSnapshot(updatedAt: string) {
  return Date.now() - Date.parse(updatedAt) > STALE_SNAPSHOT_MS;
}

function formatShortDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

interface DashboardEarningsContentProps {
  holdings: ComputedHolding[];
  totalValue: number;
  isAmountsVisible: boolean;
}

export default function DashboardEarningsContent({ holdings, totalValue, isAmountsVisible }: DashboardEarningsContentProps) {
  const { rows, uncovered, loading, error, updatedAt } = useEarningsRows(holdings, totalValue);
  const [view, setView] = useState<EarningsView>("upcoming");
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);
  const today = localToday();

  const groups = useMemo(() => {
    if (view === "reported") {
      const reported = rows
        .filter((row) => getLatestReport(row.summary))
        .sort((a, b) => getLatestReport(b.summary)!.reportedDate.localeCompare(getLatestReport(a.summary)!.reportedDate));
      return [{ label: "Most recent first", rows: reported }];
    }
    const dated = rows.filter((row) => row.summary?.upcoming);
    const result = GROUPS.map((group, index) => ({
      label: group.label,
      rows: dated.filter((row) => {
        const days = daysUntil(row.summary!.upcoming!.date, today);
        return days <= group.maxDays && (index === 0 || days > GROUPS[index - 1].maxDays);
      }),
    }));
    result.push({ label: "No date available", rows: rows.filter((row) => !row.summary?.upcoming) });
    return result.filter((group) => group.rows.length);
  }, [rows, today, view]);

  const ordered = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  const selected = ordered.find((row) => row.symbol === selectedSymbol) ?? ordered[0] ?? null;
  const reportedSummary = useMemo(() => summarizeReported(getReportedTimeline(rows, today)), [rows, today]);
  const next = rows.find((row) => row.summary?.upcoming);

  const selectRow = (symbol: string) => {
    setSelectedSymbol(symbol);
    setMobileDetailOpen(true);
    if (window.matchMedia?.("(max-width: 1023px)").matches) {
      sectionRef.current?.scrollIntoView({ block: "start" });
    }
  };

  if (!rows.length && !uncovered.length) {
    return (
      <section className="e-card px-6 py-12 text-center">
        <h2 className="text-[17px] font-semibold text-text-primary">No stocks to track</h2>
        <p className="mx-auto mt-1 max-w-sm text-[14px] text-text-secondary">
          Earnings apply to individual company stocks. ETFs, funds, crypto and cash don&apos;t report earnings.
        </p>
        <Link
          href="/dashboard/holdings"
          className="e-button e-button-primary mt-4"
        >
          Go to Holdings
        </Link>
      </section>
    );
  }

  return (
    <section ref={sectionRef} aria-label="Earnings" className="scroll-mt-24 space-y-4">
      <div className="space-y-2">
        <div
          className="e-segmented sm:max-w-xs"
          role="radiogroup"
          aria-label="Earnings view"
        >
          {(["upcoming", "reported"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={view === option}
              onClick={() => {
                setView(option);
                setSelectedSymbol(null);
                setMobileDetailOpen(false);
              }}
              className="capitalize"
            >
              {option}
            </button>
          ))}
        </div>
        {/* Only what the list can't show: loading, stale data, or nothing due. */}
        {loading ? (
          <p className="px-1 text-[14px] text-text-secondary">Loading report dates…</p>
        ) : updatedAt && isStaleSnapshot(updatedAt) ? (
          <p className="px-1 text-[14px] text-accent-amber">
            Couldn&rsquo;t refresh. Showing data from {formatShortDate(updatedAt.slice(0, 10))}.
          </p>
        ) : view === "upcoming" && !next?.summary?.upcoming ? (
          <p className="px-1 text-[14px] text-text-secondary">No upcoming report dates yet.</p>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-2xl bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">Couldn&apos;t load earnings data. {error}</div>
      ) : null}

      {view === "reported" && !loading ? (
        <div className="e-card grid grid-cols-2 gap-3 p-4 tabular-nums">
          <div>
            <div className="text-[12px] text-text-secondary">EPS beats · 12 months</div>
            <div className="mt-0.5 text-[17px] font-bold">
              <span className="text-accent-gain">{reportedSummary.beats}</span>
              <span className="text-text-muted"> / </span>
              <span className="text-accent-loss">{reportedSummary.misses} missed</span>
            </div>
          </div>
          {reportedSummary.biggestMove?.result.priceReaction ? (
            <div>
              <div className="text-[12px] text-text-secondary">Biggest move · {formatShortDate(reportedSummary.biggestMove.result.reportedDate)}</div>
              <div className={`mt-0.5 text-[17px] font-bold ${toneClass(reportedSummary.biggestMove.result.priceReaction.changePercent)}`}>
                {reportedSummary.biggestMove.row.symbol} {formatSignedPercent(reportedSummary.biggestMove.result.priceReaction.changePercent)}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <div className="skeleton h-72 rounded-[24px]" />
          <div className="skeleton hidden h-72 rounded-[24px] lg:block" />
        </div>
      ) : (
        <div className="gap-4 lg:grid lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] lg:items-start">
          <nav aria-label="Stocks" className={`${mobileDetailOpen ? "hidden lg:block" : ""} space-y-3 lg:sticky lg:top-[calc(var(--topbar-height)+16px)]`}>
            {groups.map((group) => (
              <div key={group.label}>
                <h2 className="ledger-kicker px-4 pb-1.5">{group.label}</h2>
                <ul className="e-card overflow-hidden">
                  {group.rows.map((row, index) => (
                    <li
                      key={row.symbol}
                      className={index ? "relative before:absolute before:left-16 before:right-0 before:top-0 before:h-px before:bg-border-subtle" : ""}
                    >
                      <StockItem
                        row={row}
                        view={view}
                        today={today}
                        selected={selected?.symbol === row.symbol}
                        onSelect={() => selectRow(row.symbol)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className={`${mobileDetailOpen ? "block" : "hidden"} min-w-0 lg:block`}>
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="app-press -ml-1 mb-2 inline-flex min-h-11 items-center gap-0.5 text-[17px] text-accent lg:hidden"
            >
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m12.5 4.5-5.5 5.5 5.5 5.5" />
              </svg>
              All stocks
            </button>
            <div className="e-card p-4 sm:p-5">
              {selected ? (
                <EarningsDetailView key={selected.symbol} row={selected} today={today} isAmountsVisible={isAmountsVisible} />
              ) : (
                <p className="text-sm text-text-muted">No reports to show yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {uncovered.length ? (
        <p className="px-4 text-center text-[12px] text-text-muted">
          No earnings data for {uncovered.map((holding) => holding.ticker || holding.assetName).join(", ")}.
        </p>
      ) : null}
    </section>
  );
}

function StockItem({
  row,
  view,
  today,
  selected,
  onSelect,
}: {
  row: EarningsRow;
  view: EarningsView;
  today: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const upcoming = row.summary?.upcoming ?? null;
  const latest = getLatestReport(row.summary);
  const names = [...new Set(row.holdings.map((holding) => holding.assetName))].join(" / ");
  const days = upcoming ? daysUntil(upcoming.date, today) : null;
  const move = latest?.priceReaction?.changePercent;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={`app-press flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${selected ? "lg:bg-accent-violet-bg" : "hover:bg-bg-card-hover"}`}
    >
      {row.holdings[0] ? <AssetLogo holding={row.holdings[0]} /> : null}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[16px] font-semibold text-text-primary">{names}</span>
          {view === "upcoming" && days !== null ? (
            <span className={`shrink-0 text-[13px] ${days <= 7 ? "font-semibold text-accent" : "text-text-secondary"}`}>{formatDaysUntil(days)}</span>
          ) : view === "reported" && move !== undefined && move !== null ? (
            <span className={`shrink-0 text-[13px] font-semibold tabular-nums ${toneClass(move)}`} title="Stock move after the report">
              {formatSignedPercent(move)}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-[13px] text-text-secondary">
          {row.symbol}
          {view === "upcoming"
            ? upcoming
              ? ` · ${formatEarningsDate(upcoming.date)}${upcoming.status === "confirmed" ? "" : ` · ${upcoming.status}`}`
              : " · no date yet"
            : latest
              ? ` · ${latest.fiscalQuarter} · ${formatShortDate(latest.reportedDate)}`
              : ""}
        </span>
        <span className="mt-1.5 block">
          <ResultChips result={latest} />
        </span>
      </span>
    </button>
  );
}
