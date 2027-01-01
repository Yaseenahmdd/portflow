"use client";

import { useMemo, useState } from "react";
import SwipeRow from "@/components/SwipeRow";
import AssetLogo from "@/components/AssetLogo";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import { amount, percent, toneClass } from "@/components/overview/format";
import { useRememberedState } from "@/hooks/useRememberedState";
import type { ComputedHolding, Holding } from "@/lib/constants";
import { CLASS_LABELS, REGION_COLORS, classColor, holdingClass, seriesColor } from "@/lib/asset-visuals";

type GroupBy = "class" | "platform" | "region";

const GROUP_LABELS: Record<GroupBy, string> = { class: "Class", platform: "Platform", region: "Region" };

interface Props {
  holdings: ComputedHolding[];
  isAmountsVisible: boolean;
  soldCount: number;
  onOpen: (holding: ComputedHolding) => void;
  onEdit: (holding: Holding) => void;
  onDelete: (id: string) => void;
  onAddHolding: () => void;
  onShowSold?: () => void;
}

export default function HoldingsList({
  holdings,
  isAmountsVisible,
  soldCount,
  onOpen,
  onEdit,
  onDelete,
  onAddHolding,
  onShowSold,
}: Props) {
  const { convertAed } = useDisplayCurrency();
  const [groupBy, setGroupBy] = useRememberedState<GroupBy>("holdings-group-by", "class");
  const [query, setQuery] = useRememberedState("holdings-query", "");
  const [openRowId, setOpenRowId] = useState<string | null>(null);

  const total = useMemo(() => holdings.reduce((sum, holding) => sum + holding.currentValueAed, 0), [holdings]);

  const groups = useMemo(() => {
    const search = query.trim().toLowerCase();
    const visible = holdings.filter(
      (holding) =>
        !search ||
        holding.assetName.toLowerCase().includes(search) ||
        holding.ticker.toLowerCase().includes(search) ||
        holding.platform.toLowerCase().includes(search) ||
        holding.sector.toLowerCase().includes(search)
    );
    const platforms = [...new Set(holdings.map((holding) => holding.platform))].sort();
    const map = new Map<string, { key: string; label: string; color: string; value: number; items: ComputedHolding[] }>();
    for (const holding of visible) {
      let key: string;
      let label: string;
      let color: string;
      if (groupBy === "class") {
        const assetClass = holdingClass(holding);
        key = assetClass;
        label = CLASS_LABELS[assetClass] ?? assetClass;
        color = classColor(assetClass);
      } else if (groupBy === "platform") {
        key = holding.platform || "Other";
        label = key;
        color = seriesColor(platforms.indexOf(holding.platform));
      } else {
        key = holding.geography || "Global";
        label = key;
        color = REGION_COLORS[key] ?? "#b9ae9f";
      }
      const group = map.get(key) ?? { key, label, color, value: 0, items: [] };
      group.value += holding.currentValueAed;
      group.items.push(holding);
      map.set(key, group);
    }
    return [...map.values()]
      .map((group) => ({ ...group, items: group.items.sort((a, b) => b.currentValueAed - a.currentValueAed) }))
      .sort((a, b) => b.value - a.value);
  }, [groupBy, holdings, query]);

  const shown = groups.reduce((count, group) => count + group.items.length, 0);

  const requestDelete = (holding: ComputedHolding) => {
    setOpenRowId(null);
    if (window.confirm(`Delete ${holding.assetName}? This can't be undone.`)) onDelete(holding.id);
  };

  return (
    <>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Search holdings</span>
            <svg className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
              <path strokeLinecap="round" d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search"
              enterKeyHint="search"
              autoComplete="off"
              className="h-[38px] w-full rounded-xl bg-[rgba(118,118,128,0.12)] pl-8 pr-3 text-text-primary outline-none placeholder:text-text-muted dark:bg-[rgba(118,118,128,0.24)]"
            />
          </label>
          <button
            type="button"
            onClick={onAddHolding}
            className="app-press grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl bg-accent-violet text-white"
            aria-label="Add holding"
          >
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="e-segmented flex-1" role="radiogroup" aria-label="Group by">
            {(Object.keys(GROUP_LABELS) as GroupBy[]).map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={groupBy === option}
                onClick={() => setGroupBy(option)}

              >
                {GROUP_LABELS[option]}
              </button>
            ))}
          </div>
        </div>

        {holdings.length === 0 ? (
          <div className="e-card px-6 py-10 text-center">
            <p className="text-[17px] font-semibold text-text-primary">No holdings yet</p>
            <p className="mt-1 text-[14px] text-text-secondary">Add your first holding to start tracking.</p>
            <button type="button" onClick={onAddHolding} className="app-press mt-4 rounded-full bg-accent-violet px-5 py-2.5 text-[15px] font-semibold text-white">
              Add holding
            </button>
          </div>
        ) : shown === 0 ? (
          <p className="py-10 text-center text-[15px] text-text-secondary">No holdings match &ldquo;{query}&rdquo;.</p>
        ) : (
          groups.map((group) => (
            <section key={group.key} aria-label={group.label} className="pt-1">
              <div className="flex items-baseline justify-between px-4 pb-1.5">
                <h2 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.02em] text-text-secondary">
                  <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: group.color }} aria-hidden="true" />
                  {group.label}
                </h2>
                <span className="text-[13px] tabular-nums text-text-secondary">
                  {amount(convertAed(group.value), isAmountsVisible)} · {total ? percent((group.value / total) * 100) : "—"}
                </span>
              </div>
              <div className="e-card overflow-hidden">
                {group.items.map((holding, index) => {
                  const weight = total ? (holding.currentValueAed / total) * 100 : 0;
                  // Cash doesn't move in price, so it shows a dash rather than ▲0.00%.
                  const move = holding.hasDayGain && holding.assetClass !== "Cash" ? holding.dayGainPct : null;
                  return (
                    <div key={holding.id} className={index ? "relative before:absolute before:left-16 before:right-0 before:top-0 before:z-10 before:h-px before:bg-border-subtle" : ""}>
                      <SwipeRow
                        label={`${holding.assetName}. Open details`}
                        open={openRowId === holding.id}
                        onOpenChange={(open) => setOpenRowId(open ? holding.id : null)}
                        onSelect={() => {
                          // As in iOS, a tap while a row is open only closes it.
                          if (openRowId) {
                            setOpenRowId(null);
                            return;
                          }
                          onOpen(holding);
                        }}
                        onEdit={() => {
                          setOpenRowId(null);
                          onEdit(holding);
                        }}
                        onDelete={() => requestDelete(holding)}
                      >
                        <AssetLogo holding={holding} showClassDot={groupBy !== "class"} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[16px] font-semibold text-text-primary">{holding.assetName}</span>
                          <span className="block truncate text-[13px] text-text-secondary">
                            {groupBy === "platform" ? CLASS_LABELS[holdingClass(holding)] : holding.platform} · {percent(weight)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span className="block text-[16px] font-semibold text-text-primary">
                            {amount(convertAed(holding.currentValueAed), isAmountsVisible)}
                          </span>
                          <span className={`block text-[13px] font-medium ${!move ? "text-text-muted" : toneClass(move)}`}>
                            {move === null ? "—" : move === 0 ? "0.00%" : `${move > 0 ? "▲" : "▼"} ${Math.abs(move).toFixed(2)}%`}
                          </span>
                        </span>
                      </SwipeRow>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}

        {onShowSold && soldCount > 0 ? (
          <button type="button" onClick={onShowSold} className="app-press e-card flex h-12 w-full items-center justify-between px-4 text-[15px] text-text-primary">
            Sold positions
            <span className="text-text-secondary">{soldCount} ›</span>
          </button>
        ) : null}
      </div>
    </>
  );
}
