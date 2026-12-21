"use client";

import { useMemo } from "react";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import type { ComputedHolding } from "@/lib/constants";
import { tap } from "@/lib/haptics";
import { getHoldingReturn, getHoldingTransactions } from "@/lib/holding-performance";
import { getTransactionPerformance } from "@/lib/transaction-performance";
import type { PortfolioTransaction } from "@/lib/transactions";
import { formatOrMask } from "@/lib/utils";

interface SoldPosition {
  holding: ComputedHolding;
  lastSold: string | null;
  investedAed: number;
  proceedsAed: number;
  gainAed: number;
  percent: number | null;
}

/** Holdings sold down to nothing, with what each made: realized gain and dividends, minus fees. */
export function getSoldPositions(
  closedHoldings: ComputedHolding[],
  transactions: PortfolioTransaction[],
  inrToAedRate: number
): SoldPosition[] {
  return closedHoldings
    .map((holding) => {
      const activity = getHoldingTransactions(holding, transactions);
      const result = getHoldingReturn(holding, activity, inrToAedRate);
      const { soldCostBasisAed, realizedGainAed } = getTransactionPerformance(activity, { inrToAedRate });
      const sells = activity.filter(({ type }) => type === "sell").map(({ date }) => date).sort();
      return {
        holding,
        lastSold: sells.at(-1) ?? null,
        investedAed: soldCostBasisAed,
        proceedsAed: soldCostBasisAed + realizedGainAed,
        gainAed: result.totalAed,
        percent: result.percent,
      };
    })
    .sort(
      (first, second) =>
        (second.lastSold || "").localeCompare(first.lastSold || "") ||
        first.holding.assetName.localeCompare(second.holding.assetName)
    );
}

function formatDate(date: string | null) {
  if (!date) return "No sell recorded";
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function tone(value: number) {
  if (value > 0) return "text-accent-gain";
  if (value < 0) return "text-accent-loss";
  return "text-text-primary";
}

function formatPercent(value: number | null) {
  return value === null ? "—" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export default function SoldPositions({
  holdings,
  transactions,
  inrToAedRate,
  isAmountsVisible,
  onView,
}: {
  holdings: ComputedHolding[];
  transactions: PortfolioTransaction[];
  inrToAedRate: number;
  isAmountsVisible: boolean;
  onView: (holding: ComputedHolding) => void;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const positions = useMemo(
    () => getSoldPositions(holdings, transactions, inrToAedRate),
    [holdings, transactions, inrToAedRate]
  );
  const totalGainAed = positions.reduce((sum, { gainAed }) => sum + gainAed, 0);
  const totalInvestedAed = positions.reduce((sum, { investedAed }) => sum + investedAed, 0);

  const money = (valueAed: number) => formatOrMask(convertAed(valueAed), displayCurrency, isAmountsVisible);
  const signed = (valueAed: number) =>
    `${valueAed > 0 ? "+" : valueAed < 0 ? "−" : ""}${money(Math.abs(valueAed))}`;

  return (
    <section className="dashboard-card overflow-hidden rounded-xl border border-border-default bg-bg-card">
      <div className="flex items-end justify-between gap-3 border-b border-border-default p-4">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <div>
            <div className="ledger-kicker hidden sm:block">Closed positions</div>
            <h2 className="mt-0.5 text-xl font-semibold tracking-[-0.025em] text-text-primary">Sold</h2>
          </div>
          <span className="text-[13px] text-text-muted sm:text-sm">{positions.length}</span>
        </div>
        {positions.length ? (
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-[0.1em] text-text-muted">Realized</div>
            <div className={`font-mono text-[14px] font-semibold tabular-nums sm:text-base ${tone(totalGainAed)}`}>
              {signed(totalGainAed)}
              <span className="ml-1.5 text-[12px] font-medium sm:text-[13px]">
                {formatPercent(totalInvestedAed > 0 ? (totalGainAed / totalInvestedAed) * 100 : null)}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {positions.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <div className="text-sm font-semibold text-text-primary">No sold positions yet</div>
          <p className="mx-auto mt-1.5 max-w-xs text-xs leading-5 text-text-muted">
            When you sell all of a holding in Activity, it moves here with what it made.
          </p>
        </div>
      ) : (
        <>
          <div className="sm:hidden">
            {positions.map(({ holding, lastSold, gainAed, percent }) => (
              <button
                key={holding.id}
                type="button"
                onClick={() => { tap(); onView(holding); }}
                className="flex w-full items-center justify-between gap-4 border-t border-border-default/60 px-4 py-3 text-left transition-colors first:border-t-0 active:bg-bg-elevated"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold leading-5 text-text-primary">{holding.assetName}</span>
                  <span className="mt-0.5 block truncate text-[12px] leading-4 text-text-muted">
                    {holding.platform} · {formatDate(lastSold)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block font-mono text-[13px] font-semibold leading-5 tabular-nums ${tone(gainAed)}`}>{signed(gainAed)}</span>
                  <span className={`mt-0.5 block text-[12px] leading-4 tabular-nums ${percent === null ? "text-text-muted" : tone(percent)}`}>
                    {formatPercent(percent)}
                  </span>
                </span>
              </button>
            ))}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-border-default bg-bg-elevated/50 text-[11px] uppercase tracking-[0.1em] text-text-muted">
                <tr>
                  <th className="px-5 py-3">Asset</th>
                  <th className="px-3 py-3">Last sold</th>
                  <th className="px-3 py-3 text-right">Invested</th>
                  <th className="px-3 py-3 text-right">Proceeds</th>
                  <th className="px-3 py-3 text-right">{`Gain (${displayCurrency})`}</th>
                  <th className="px-5 py-3 text-right">Return</th>
                </tr>
              </thead>
              <tbody>
                {positions.map(({ holding, lastSold, investedAed, proceedsAed, gainAed, percent }) => (
                  <tr
                    key={holding.id}
                    className="cursor-pointer border-b border-border-default/60 last:border-b-0 hover:bg-bg-elevated"
                    onClick={() => onView(holding)}
                  >
                    <td className="px-5 py-3">
                      <div className="font-semibold text-text-primary">{holding.assetName}</div>
                      <div className="text-xs text-text-muted">
                        {[holding.ticker, holding.platform].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-text-secondary">{formatDate(lastSold)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums text-text-secondary">{money(investedAed)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums text-text-secondary">{money(proceedsAed)}</td>
                    <td className={`whitespace-nowrap px-3 py-3 text-right font-mono font-semibold tabular-nums ${tone(gainAed)}`}>{signed(gainAed)}</td>
                    <td className={`whitespace-nowrap px-5 py-3 text-right font-mono tabular-nums ${percent === null ? "text-text-muted" : tone(percent)}`}>
                      {formatPercent(percent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
