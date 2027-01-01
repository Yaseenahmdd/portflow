"use client";

import { memo, useCallback, useMemo, useState } from "react";
import AssetLogo from "@/components/AssetLogo";
import { useRememberedState } from "@/hooks/useRememberedState";
import { ASSET_CLASS_OPTIONS, GEOGRAPHY_OPTIONS, RISK_OPTIONS, type ComputedHolding, type Holding } from "@/lib/constants";
import { formatOrMask, formatQuoteAge } from "@/lib/utils";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";

interface Props {
  holdings: ComputedHolding[];
  isAmountsVisible: boolean;
  onView: (holding: Holding) => void;
  onEdit: (holding: Holding) => void;
  onDelete: (id: string) => void;
  onPriceUpdate: (id: string, price: number) => void;
  onAddHolding: () => void;
  onExport?: () => void;
  /** Fully sold positions, opened from the filters menu. */
  soldCount?: number;
  onShowSold?: () => void;
}

type FilterState = {
  platform: string;
  assetClass: string;
  geography: string;
  risk: string;
  search: string;
};
const DEFAULT_FILTERS: Omit<FilterState, "search"> = {
  platform: "All",
  assetClass: "All",
  geography: "All",
  risk: "All",
};

export default function HoldingsTable({ holdings, isAmountsVisible, onView, onEdit, onDelete, onPriceUpdate, onAddHolding, onExport, soldCount = 0, onShowSold }: Props) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const formatPortfolioAmount = (value: number) =>
    formatOrMask(convertAed(value), displayCurrency, isAmountsVisible);
  const formatPortfolioAmountWithoutCurrency = (value: number) =>
    formatPortfolioAmount(value).replace(displayCurrency === "AED" ? /^AED\s*/ : /^\$\s*/, "");
  const [filters, setFilters] = useRememberedState<FilterState>("holdings-filters", {
    ...DEFAULT_FILTERS,
    search: "",
  });
  const [actionMenuId, setActionMenuId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useRememberedState<string | null>("holdings-sort-key", null);
  const [sortDir, setSortDir] = useRememberedState<"asc" | "desc">("holdings-sort-dir", "desc");

  const platforms = useMemo(() => ["All", ...new Set(holdings.map((holding) => holding.platform))], [holdings]);
  const activeFilterCount = [
    filters.platform !== "All",
    filters.assetClass !== "All",
    filters.geography !== "All",
    filters.risk !== "All",
  ].filter(Boolean).length;
  const hasActiveFilters = activeFilterCount > 0 || Boolean(filters.search.trim());

  const filteredHoldings = useMemo(() => {
    return holdings.filter((holding) => {
      const matchesPlatform = filters.platform === "All" || holding.platform === filters.platform;
      const matchesAssetClass = filters.assetClass === "All" || holding.assetClass === filters.assetClass;
      const matchesGeography = filters.geography === "All" || holding.geography === filters.geography;
      const matchesRisk = filters.risk === "All" || holding.risk === filters.risk;
      const query = filters.search.trim().toLowerCase();

      const matchesSearch =
        !query ||
        holding.assetName.toLowerCase().includes(query) ||
        holding.ticker.toLowerCase().includes(query) ||
        holding.sector.toLowerCase().includes(query);

      return matchesPlatform && matchesAssetClass && matchesGeography && matchesRisk && matchesSearch;
    });
  }, [filters, holdings]);

  const sortedHoldings = useMemo(() => {
    if (!sortKey) return filteredHoldings;

    const getValue = (h: ComputedHolding): number | string => {
      switch (sortKey) {
        case "asset": return h.assetName.toLowerCase();
        case "value": return h.currentValue;
        case "allocation": return h.investedAmountAed;
        case "currentAed": return h.currentValueAed;
        case "dayGain": return h.dayGainAed;
        case "pl": return h.gainLossAed;
        case "plPct": return h.gainLossPct;
        default: return 0;
      }
    };

    return [...filteredHoldings].sort((a, b) => {
      const va = getValue(a);
      const vb = getValue(b);
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredHoldings, sortKey, sortDir]);

  const totalInvestedAed = useMemo(
    () => filteredHoldings.reduce((sum, holding) => sum + holding.investedAmountAed, 0),
    [filteredHoldings]
  );

  const handleSort = useCallback((key: string) => {
    if (sortKey === key) {
      if (sortDir === "desc") {
        setSortDir("asc");
      } else {
        setSortKey(null);
        setSortDir("desc");
      }
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }, [sortKey, sortDir, setSortDir, setSortKey]);

  function handleDeleteClick(holding: ComputedHolding) {
    setPendingDeleteId(holding.id);
  }

  function confirmDelete(id: string) {
    onDelete(id);
    setPendingDeleteId(null);
    setActionMenuId(null);
  }

  function formatQuantity(quantity: number) {
    if (quantity < 1) {
      return quantity.toFixed(7).replace(/0+$/, "").replace(/\.$/, "");
    }

    return quantity.toLocaleString();
  }

  function getAssetMetaLine(holding: ComputedHolding) {
    const formattedQuantity = formatQuantity(holding.quantity);
    return {
      ticker: holding.ticker,
      quantity: formattedQuantity,
    };
  }

  function formatSignedPercent(value: number) {
    return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
  }

  function clearAllFilters() {
    setFilters({ ...DEFAULT_FILTERS, search: "" });
  }

  return (
    <section className="e-card overflow-hidden">
      <div className="border-b border-border-default p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2.5">
            <div>
              <h2 className="text-[17px] font-semibold text-text-primary">All holdings</h2>
            </div>
            <span className="hidden text-sm text-text-muted sm:inline">{holdings.length} holdings</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-3">
            {hasActiveFilters ? (
              <>
                <div className="hidden text-sm text-text-muted sm:block">
                  {filteredHoldings.length} of {holdings.length}
                </div>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="hidden min-h-10 items-center px-1 text-sm font-medium text-text-secondary hover:text-text-primary sm:inline-flex"
                >
                  Clear filters
                </button>
              </>
            ) : null}
            {onShowSold && soldCount > 0 ? (
              <button
                type="button"
                onClick={() => { onShowSold(); }}
                className="hidden min-h-10 items-center px-1 text-[13px] text-text-muted hover:text-text-secondary sm:inline-flex"
              >
                Sold ({soldCount})
              </button>
            ) : null}
            {onExport && holdings.length > 0 ? (
              <button
                type="button"
                onClick={() => { onExport(); }}
                className="hidden h-10 w-10 items-center justify-center rounded-lg border border-border-default bg-bg-card text-text-secondary transition-[background-color,color,transform] hover:bg-bg-elevated hover:text-text-primary active:scale-[0.97] sm:inline-flex"
                aria-label="Export to Excel"
                title="Export to Excel"
              >
                <svg className="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" />
                </svg>
              </button>
            ) : null}
            <button
              onClick={() => { onAddHolding(); }}
              className="inline-flex h-10 w-10 items-center justify-center gap-2 rounded-lg bg-accent-violet text-white transition-[filter,transform] hover:brightness-105 active:scale-[0.97] sm:w-auto sm:px-4"
              aria-label="Add holding"
            >
              <svg className="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              </svg>
              <span className="hidden text-sm font-semibold sm:inline">Add holding</span>
            </button>
          </div>
        </div>

        <div className="mt-3 hidden gap-2.5 sm:grid sm:grid-cols-2 lg:grid-cols-[minmax(240px,1.5fr)_repeat(4,minmax(130px,1fr))]">
          <FilterInput label="Search" value={filters.search} onChange={(value) => setFilters({ ...filters, search: value })} placeholder="Asset, ticker, sector" />
          <FilterSelect label="Platform" value={filters.platform} options={platforms} onChange={(value) => setFilters({ ...filters, platform: value })} />
          <FilterSelect label="Class" value={filters.assetClass} options={["All", ...ASSET_CLASS_OPTIONS]} onChange={(value) => setFilters({ ...filters, assetClass: value })} />
          <FilterSelect label="Geography" value={filters.geography} options={["All", ...GEOGRAPHY_OPTIONS]} onChange={(value) => setFilters({ ...filters, geography: value })} />
          <FilterSelect label="Risk" value={filters.risk} options={["All", ...RISK_OPTIONS]} onChange={(value) => setFilters({ ...filters, risk: value })} />
        </div>
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-border-default bg-bg-elevated/50 text-[11px] uppercase tracking-[0.1em] text-text-muted">
            <tr>
              <th className="w-10 whitespace-nowrap px-3 py-3 text-center">#</th>
              <SortHeader label="Asset" sortKey="asset" currentKey={sortKey} dir={sortDir} onSort={handleSort} className="px-5 py-3" />
              <th className="px-3 py-3">Price</th>
              <th className="px-3 py-3 text-center">Avg cost</th>
              <SortHeader label="Value" sortKey="value" currentKey={sortKey} dir={sortDir} onSort={handleSort} className="px-3 py-3 text-center" />
              <SortHeader label="Allocation" sortKey="allocation" currentKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader sortKey="currentAed" currentKey={sortKey} dir={sortDir} onSort={handleSort}>
                <div>Current</div>
                <div>(Invested)</div>
              </SortHeader>
              <SortHeader label="Day Gain" sortKey="dayGain" currentKey={sortKey} dir={sortDir} onSort={handleSort} />
              <SortHeader label={`P/L (${displayCurrency})`} sortKey="pl" currentKey={sortKey} dir={sortDir} onSort={handleSort} />
              <th className="px-3 py-3">Updated</th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody>
            {sortedHoldings.length ? (
              sortedHoldings.map((holding, index) => (
                <tr key={holding.id} className="cursor-pointer border-b border-border-subtle hover:bg-bg-elevated" onClick={() => onView(holding)}>
                  <td className="w-10 whitespace-nowrap px-3 py-3.5 text-center font-mono text-xs font-semibold text-text-muted">
                    {index + 1}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                    <AssetLogo holding={holding} size={32} />
                    <div className="min-w-0">
                    <div className="font-medium text-text-primary">{holding.assetName}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-text-muted">
                      {getAssetMetaLine(holding).ticker ? (
                        <span className="rounded-md bg-bg-elevated px-1.5 py-0.5 font-mono text-[11px] text-text-secondary">
                          {getAssetMetaLine(holding).ticker}
                        </span>
                      ) : null}
                      {getAssetMetaLine(holding).ticker ? <span>&bull;</span> : null}
                      <span>{getAssetMetaLine(holding).quantity}</span>
                    </div>
                    </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <input
                      type="number"
                      step="any"
                      value={holding.currentPrice || ""}
                      onChange={(event) => onPriceUpdate(holding.id, Number(event.target.value))}
                      onClick={(event) => event.stopPropagation()}
                      className="w-24 rounded-lg border border-border-default px-2 py-1.5 font-mono text-sm"
                      placeholder="0"
                    />
                    {holding.priceSession === "pre-market" ? <div className="mt-1 whitespace-nowrap text-[10px] font-semibold text-accent-violet">Pre-market</div> : null}
                  </td>
                  <td className="px-3 py-3 text-center font-mono text-text-secondary">
                    {formatOrMask(holding.avgBuyPrice, holding.currency, isAmountsVisible)}
                  </td>
                  <td className="px-3 py-3 text-center font-mono text-text-secondary">
                    {formatOrMask(holding.currentValue, holding.currency, isAmountsVisible)}
                  </td>
                  <td className="px-3 py-3 text-center">
                    <div className="font-mono text-text-primary">
                      {totalInvestedAed ? `${((holding.investedAmountAed / totalInvestedAed) * 100).toFixed(2)}%` : "0.00%"}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-mono text-text-primary">
                      {formatPortfolioAmount(holding.currentValueAed)}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-text-muted">
                      ({formatPortfolioAmountWithoutCurrency(holding.investedAmountAed)})
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {holding.hasDayGain ? (
                      <>
                        <div className={`font-mono font-medium ${holding.dayGainAed >= 0 ? "text-accent-gain" : "text-accent-loss"}`}>
                          {formatPortfolioAmount(holding.dayGainAed)}
                        </div>
                        <div className={`mt-0.5 text-xs ${holding.dayGainAed >= 0 ? "text-accent-gain/80" : "text-accent-loss/80"}`}>
                          {holding.dayGainPct === null ? "—" : formatSignedPercent(holding.dayGainPct)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-mono font-medium text-text-muted">—</div>
                        <div className="mt-0.5 text-xs text-text-muted">—</div>
                      </>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className={`font-mono font-medium ${holding.gainLossAed >= 0 ? "text-accent-gain" : "text-accent-loss"}`}>
                      {formatPortfolioAmount(holding.gainLossAed)}
                    </div>
                    <div className="mt-0.5 text-xs text-text-secondary">
                      {formatSignedPercent(holding.gainLossPct)}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-text-muted">{formatQuoteAge(holding)}</td>
                  <td className="relative px-3 py-3">
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        setActionMenuId(actionMenuId === holding.id ? null : holding.id);
                      }}
                      className="rounded-lg border border-border-default bg-bg-card px-2.5 py-1.5 text-xs text-text-secondary hover:bg-bg-elevated"
                    >
                      ...
                    </button>
                    {actionMenuId === holding.id && (
                      <div className="absolute right-3 top-12 z-20 min-w-28 overflow-hidden e-card shadow-xl">
                        {pendingDeleteId === holding.id ? (
                          <>
                            <div className="px-4 py-2.5 text-xs font-medium text-accent-loss">Delete {holding.assetName}?</div>
                            <button
                              onClick={(event) => { event.stopPropagation(); confirmDelete(holding.id); }}
                              className="block w-full px-4 py-2.5 text-left text-xs font-semibold text-accent-loss hover:bg-accent-loss-bg"
                            >
                              Confirm delete
                            </button>
                            <button
                              onClick={(event) => { event.stopPropagation(); setPendingDeleteId(null); }}
                              className="block w-full px-4 py-2.5 text-left text-xs text-text-secondary hover:bg-bg-elevated"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={(event) => {
                                event.stopPropagation();
                                onEdit(holding);
                                setActionMenuId(null);
                              }}
                              className="block w-full px-4 py-2.5 text-left text-xs text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
                            >
                              Edit
                            </button>
                            <button
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDeleteClick(holding);
                              }}
                              className="block w-full px-4 py-2.5 text-left text-xs text-accent-loss hover:bg-bg-elevated"
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={11} className="py-12 text-center text-text-muted">
                  Add a holding to begin your portfolio ledger.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const SortHeader = memo(function SortHeader({
  label,
  sortKey,
  currentKey,
  dir,
  onSort,
  className,
  children,
}: {
  label?: string;
  sortKey: string;
  currentKey: string | null;
  dir: "asc" | "desc";
  onSort: (key: string) => void;
  className?: string;
  children?: React.ReactNode;
}) {
  const isActive = currentKey === sortKey;
  return (
    <th
      className={`${className || "px-3 py-3"} group cursor-pointer select-none transition-colors`}
      onClick={() => onSort(sortKey)}
    >
      <div className="inline-flex items-center gap-1">
        <div className="leading-tight transition-colors text-text-muted group-hover:text-text-primary">
          {children || label}
        </div>
        <span
          className={`text-[10px] transition-colors group-hover:text-text-secondary ${isActive ? "text-text-primary" : "text-text-muted"}`}
        >
          {isActive ? (dir === "asc" ? "\u25B2" : "\u25BC") : "\u21C5"}
        </span>
      </div>
    </th>
  );
});

function FilterInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="text-sm">
      <span className="mb-1 block text-xs font-medium text-text-secondary">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-border-default px-3 text-sm"
      />
    </label>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="text-sm">
      <span className="mb-1 block text-xs font-medium text-text-secondary">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-lg border border-border-default px-3 text-sm">
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

