"use client";

import { useMemo, useState } from "react";
import { monthlyInvestments, summarizeInvestments } from "@/lib/monthly-investments";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import { useDashboardStateContext } from "./DashboardStateProvider";
import { useDisplayCurrency } from "./DisplayCurrencyProvider";

const ranges = ["3M", "5M", "YTD", "12M", "All"] as const;
const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const dates = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const label = (key: string) => dates.format(new Date(key + "-01T00:00:00Z"));

export default function MonthlyInvestments() {
  const { transactions, inrToAedRate, fundingHistory, isAmountsVisible } = useDashboardStateContext();
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const [range, setRange] = useState<typeof ranges[number]>("All");
  const today = getDubaiDateKey(new Date());
  const history = useMemo(
    () => monthlyInvestments(transactions, inrToAedRate, today, fundingHistory),
    [transactions, inrToAedRate, today, fundingHistory]
  );
  if (!history.length) return null;
  const months = range === "All" ? history : range === "YTD"
    ? history.filter(m => m.key.startsWith(today.slice(0, 4)))
    : history.slice(-parseInt(range, 10));
  const { total, average, active, activeAverage, platforms } = summarizeInvestments(months);
  const money = (value: number) => isAmountsVisible ? numbers.format(convertAed(value)) : "••••";
  const metrics = [
    ["Monthly average", money(average)],
    ["Total invested", money(total)],
    ["Active month avg.", active ? money(activeAverage) : "—"],
  ];

  return (
    <section aria-label="Monthly investments" className="dashboard-card min-w-0 overflow-hidden rounded-2xl border border-border-default bg-bg-card shadow-sm">
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight text-text-primary">Monthly investments</h2>
            <p className="mt-1 text-xs text-text-muted">
              {label(months[0].key)} – {label(months[months.length - 1].key)} · {displayCurrency} · Estimated
            </p>
          </div>
          <div role="group" aria-label="Investment period" className="flex w-full gap-1 sm:w-auto">
            {ranges.map(option => (
              <button key={option} type="button" aria-pressed={option === range} onClick={() => setRange(option)}
                className="min-h-10 flex-1 rounded-lg px-3 text-xs font-medium text-text-muted hover:text-text-primary aria-pressed:bg-accent-violet/10 aria-pressed:text-accent-violet">
                {option}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 grid gap-5 lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-10">
          <div>
            <dl className="grid grid-cols-3 gap-2">
              {metrics.map(([name, value], i) => (
                <div key={name} className="flex flex-col justify-between gap-1">
                  <dt className="text-xs text-text-muted">{name}</dt>
                  <dd className={`break-words font-mono text-lg font-semibold tracking-tight sm:text-2xl ${i ? "text-text-primary" : "text-accent-violet"}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-text-muted">{active} of {months.length} months active · Through {Number(today.slice(-2))} {label(today.slice(0, 7))}</p>
          </div>
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-xs">
            {platforms.map(([name, value]) => (
              <div key={name} className="contents">
                <span className="max-w-28 truncate text-text-primary" title={name}>{name}</span>
                <div className="h-1.5 overflow-hidden rounded-full bg-border-default" aria-hidden="true">
                  {isAmountsVisible && <div className="h-full rounded-full bg-accent-violet" style={{ width: (100 * value / total) + "%" }} />}
                </div>
                <span className="text-right font-mono text-text-primary">{money(value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <details className="border-t border-border-default">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-text-primary hover:text-accent-violet sm:px-5">Monthly breakdown</summary>
        <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label="Monthly contributions by platform">
          <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-bg-card text-text-muted">
              <tr>
                <th scope="col" className="sticky left-0 bg-bg-card px-4 py-3 text-left">Month</th>
                <th scope="col" className="px-3">Total ({displayCurrency})</th>
                {platforms.map(([name]) => <th key={name} scope="col" className="px-4">{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {months.slice().reverse().map(month => (
                <tr key={month.key} className="border-t border-border-default text-text-primary">
                  <th scope="row" className="sticky left-0 bg-bg-card px-4 py-3 text-left font-medium">{label(month.key)}</th>
                  <td className="px-3 font-semibold">{money(month.total)}</td>
                  {platforms.map(([name]) => (
                    <td key={name} className="px-4 text-text-muted">{month.amounts.has(name) ? money(month.amounts.get(name)!) : "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border-default font-semibold text-text-primary">
              <tr>
                <th scope="row" className="sticky left-0 bg-bg-card px-4 py-3 text-left">Monthly avg.</th>
                <td className="px-3">{money(average)}</td>
                {platforms.map(([name, value]) => <td key={name} className="px-4">{money(value / months.length)}</td>)}
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="border-t border-border-default px-4 py-3 text-xs leading-relaxed text-text-muted sm:px-5">
          Counts deposits and uses purchases to estimate earlier contributions. Amounts use current conversion rates.
          {fundingHistory && ` Includes reconstructed ${fundingHistory.platform} funding and excludes known balancing entries.`}
          {" "}Monthly averages include months with no contributions. Active averages skip them.
        </p>
      </details>
    </section>
  );
}
