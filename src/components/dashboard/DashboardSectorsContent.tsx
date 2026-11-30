"use client";

import { useMemo, type CSSProperties } from "react";
import SectorPie, { DEFAULT_SECTOR_COLORS } from "@/components/SectorPie";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import type { ComputedHolding } from "@/lib/constants";
import { formatOrMask } from "@/lib/utils";

// Point SectorPie's theme variables at Portflow's tokens so it follows light/dark mode.
const SECTOR_PIE_THEME = {
  "--sector-pie-bg": "var(--color-bg-card)",
  "--sector-pie-border": "var(--color-border-default)",
  "--sector-pie-text": "var(--color-text-primary)",
  "--sector-pie-muted": "var(--color-text-muted)",
} as CSSProperties;

interface SectorRow {
  label: string;
  valueAed: number;
  tickers: string[];
  /** Index into the pie colours; null for rows the pie leaves out (zero or negative). */
  colorIndex: number | null;
}

function buildSectorRows(holdings: ComputedHolding[], cashAed: number): SectorRow[] {
  const grouped = new Map<string, { valueAed: number; tickers: string[] }>();

  for (const holding of holdings) {
    if (holding.quantity <= 0) continue;
    const label = holding.sector.trim() || "Uncategorized";
    const entry = grouped.get(label) ?? { valueAed: 0, tickers: [] };
    entry.valueAed += holding.currentValueAed;
    const ticker = holding.ticker.trim() || holding.assetName;
    if (ticker && !entry.tickers.includes(ticker)) entry.tickers.push(ticker);
    grouped.set(label, entry);
  }

  if (cashAed !== 0) {
    grouped.set("Cash", { valueAed: cashAed, tickers: [] });
  }

  // Positive rows first, largest first, so their order matches the pie's colour order.
  const sorted = [...grouped.entries()]
    .map(([label, entry]) => ({ label, ...entry }))
    .sort((a, b) => b.valueAed - a.valueAed);

  let nextColor = 0;
  return sorted.map((row) => ({
    ...row,
    tickers: [...row.tickers].sort((a, b) => a.localeCompare(b)),
    colorIndex: row.valueAed > 0 ? nextColor++ : null,
  }));
}

function SectorCard({ kicker, title, children }: { kicker: string; title: string; children: React.ReactNode }) {
  return (
    <section className="dashboard-card min-w-0 overflow-hidden rounded-2xl border border-border-default bg-bg-card shadow-sm">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <div className="ledger-kicker">{kicker}</div>
        <h2 className="mt-1 font-display text-base font-semibold tracking-[-0.02em] text-text-primary">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default function DashboardSectorsContent({
  holdings,
  cashAed,
  isAmountsVisible,
}: {
  holdings: ComputedHolding[];
  cashAed: number;
  isAmountsVisible: boolean;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const rows = useMemo(() => buildSectorRows(holdings, cashAed), [holdings, cashAed]);
  const totalAed = rows.reduce((sum, row) => sum + row.valueAed, 0);
  const money = (valueAed: number) => formatOrMask(convertAed(valueAed), displayCurrency, isAmountsVisible);
  const percent = (valueAed: number) => (totalAed > 0 ? `${((valueAed / totalAed) * 100).toFixed(2)}%` : "—");
  const pieData = useMemo(() => rows.map((row) => ({ label: row.label, value: row.valueAed })), [rows]);

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <SectorCard kicker="Allocation" title="Sector allocation">
        <div className="mt-3 overflow-x-auto" role="region" aria-label="Sector allocation table" tabIndex={0}>
          <table className="w-full text-[13px] leading-4 sm:min-w-[560px]">
            <caption className="sr-only">Market value and share of the portfolio for each sector</caption>
            <thead className="bg-bg-elevated text-xs text-text-muted">
              <tr>
                <th scope="col" className="px-4 py-2 text-left font-medium sm:px-5">Sector</th>
                <th scope="col" className="hidden px-3 py-2 text-left font-medium sm:table-cell">Holdings</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Market value</th>
                <th scope="col" className="px-4 py-2 text-right font-medium sm:px-5">% of total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {rows.map((row) => (
                <tr key={row.label} className="hover:bg-bg-elevated/50">
                  <th scope="row" className="px-4 py-2 text-left font-medium text-text-primary sm:px-5">
                    <span className="inline-flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor:
                            row.colorIndex === null
                              ? "transparent"
                              : DEFAULT_SECTOR_COLORS[row.colorIndex % DEFAULT_SECTOR_COLORS.length],
                        }}
                      />
                      {row.label}
                    </span>
                    {row.tickers.length ? (
                      <span className="mt-0.5 block pl-4 text-[11px] font-normal text-text-muted sm:hidden">{row.tickers.join(", ")}</span>
                    ) : null}
                  </th>
                  <td className="hidden px-3 py-2 text-xs text-text-muted sm:table-cell">{row.tickers.join(", ") || "—"}</td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right font-mono text-xs ${row.valueAed < 0 ? "text-accent-loss" : "text-text-primary"}`}>
                    {money(row.valueAed)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs text-text-primary sm:px-5">{percent(row.valueAed)}</td>
                </tr>
              ))}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-text-muted">Add holdings to see your sector split.</td>
                </tr>
              ) : null}
            </tbody>
            {rows.length > 0 ? (
              <tfoot className="border-t border-border-default bg-bg-elevated/50 font-semibold text-text-primary">
                <tr>
                  <th scope="row" className="px-4 py-2 text-left sm:px-5">Total</th>
                  <td className="hidden sm:table-cell" />
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-xs">{money(totalAed)}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs sm:px-5">{totalAed > 0 ? "100.00%" : "—"}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </SectorCard>

      <SectorCard kicker="Breakdown" title="Sector breakdown">
        <SectorPie
          data={pieData}
          formatValue={(value) => money(value)}
          emptyMessage="Add holdings to see your sector split."
          className="p-4 sm:p-5"
          style={SECTOR_PIE_THEME}
        />
      </SectorCard>
    </div>
  );
}
