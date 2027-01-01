"use client";

import { Drawer } from "@base-ui/react/drawer";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import AssetLogo from "@/components/AssetLogo";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import { MASK, amount, signedAmount, signedPercent, toneClass } from "@/components/overview/format";
import { useHoldingPriceHistory } from "@/hooks/useHoldingMarketData";
import type { ComputedHolding } from "@/lib/constants";
import {
  buildHoldingPriceSeries,
  getFirstPurchaseDate,
  getHoldingReturn,
  getHoldingTransactions,
  type HoldingPricePoint,
} from "@/lib/holding-performance";
import { addDays } from "@/lib/mcp/periods";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import type { PortfolioTransaction } from "@/lib/transactions";
import { formatMoney } from "@/lib/utils";

const RANGES = [
  { label: "1W", days: 7 },
  { label: "1M", days: 30 },
  { label: "1Y", days: 365 },
  { label: "All", days: 0 },
] as const;
type Range = (typeof RANGES)[number]["label"];

function PriceLine({ points, loading }: { points: HoldingPricePoint[]; loading: boolean }) {
  if (loading) return <div className="skeleton h-[150px] rounded-2xl" />;
  if (points.length < 2) {
    return <div className="grid h-[150px] place-items-center text-[14px] text-text-muted">No price history yet</div>;
  }
  const prices = points.map((point) => point.price);
  const min = Math.min(...prices);
  const range = Math.max(...prices) - min || 1;
  const coords = points.map((point, index) => [
    (index / (points.length - 1)) * 100,
    92 - ((point.price - min) / range) * 84,
  ]);
  const line = coords.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const rising = prices[prices.length - 1] >= prices[0];
  const stroke = rising ? "var(--color-accent-gain)" : "var(--color-accent-loss)";
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-[150px] w-full" aria-hidden="true">
      <defs>
        <linearGradient id="sheet-price-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={stroke} stopOpacity="0.2" />
          <stop offset="1" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L100 100 L0 100 Z`} fill="url(#sheet-price-fill)" />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function SheetBody({
  holding,
  transactions,
  totalValueAed,
  inrToAedRate,
  isAmountsVisible,
  onEdit,
}: {
  holding: ComputedHolding;
  transactions: PortfolioTransaction[];
  totalValueAed: number;
  inrToAedRate: number;
  isAmountsVisible: boolean;
  onEdit: () => void;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const [today] = useState(() => getDubaiDateKey(new Date()));
  const [range, setRange] = useState<Range>("1M");

  const activity = useMemo(() => getHoldingTransactions(holding, transactions), [holding, transactions]);
  const result = useMemo(() => getHoldingReturn(holding, activity, inrToAedRate), [activity, holding, inrToAedRate]);
  const firstPurchase = getFirstPurchaseDate(activity);
  const yearAgo = addDays(today, -365);
  const chartStart = firstPurchase && firstPurchase < yearAgo ? addDays(firstPurchase, -30) : yearAgo;
  const history = useHoldingPriceHistory(holding, chartStart);
  const series = useMemo(
    () => buildHoldingPriceSeries(history.data ?? [], activity, today, holding.currentPrice),
    [activity, history.data, holding.currentPrice, today]
  );
  const days = RANGES.find((option) => option.label === range)?.days ?? 0;
  const visible = days ? series.filter((point) => point.date >= addDays(today, -days)) : series;
  const rangeChange = visible.length > 1 ? (visible[visible.length - 1].price / visible[0].price - 1) * 100 : null;

  const value = convertAed(holding.currentValueAed);
  const integer = Math.trunc(value);
  const fraction = Math.round(Math.abs(value - integer) * 100) % 100;
  const move = holding.hasDayGain ? holding.dayGainPct : null;
  const weight = totalValueAed ? (holding.currentValueAed / totalValueAed) * 100 : 0;

  const priceGain = result.unrealizedAed + result.realizedAed;
  const parts = [
    { label: "Price", value: priceGain, color: "var(--color-accent-violet)" },
    { label: "Dividends", value: result.dividendsAed, color: "#5fd3b5" },
    { label: "Fees", value: -result.feesAed, color: "#b9ae9f" },
  ].filter((part) => Math.abs(part.value) > 0.005);
  const partsTotal = parts.reduce((sum, part) => sum + Math.abs(part.value), 0);

  const rows: [string, React.ReactNode][] = [
    [
      "Average cost",
      isAmountsVisible ? formatMoney(holding.avgBuyPrice, holding.currency) : MASK,
    ],
    [
      "Total return",
      <span key="r" className={toneClass(result.totalAed)}>
        {signedAmount(convertAed(result.totalAed), isAmountsVisible)}
        {result.percent !== null ? ` · ${signedPercent(result.percent, 1)}` : ""}
      </span>,
    ],
    ["Portfolio weight", `${weight.toFixed(1)}%`],
  ];
  if (firstPurchase) {
    rows.push([
      "Held since",
      new Date(`${firstPurchase}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" }),
    ]);
  }

  return (
    <>
      <div className="flex items-center gap-3">
        <AssetLogo holding={holding} size={44} />
        <div className="min-w-0 flex-1">
          <Drawer.Title className="truncate text-[20px] font-bold text-text-primary">{holding.assetName}</Drawer.Title>
          <Drawer.Description className="truncate text-[13px] text-text-secondary">
            {[holding.ticker, holding.geography, holding.platform].filter(Boolean).join(" · ")}
          </Drawer.Description>
        </div>
        <Drawer.Close className="app-press grid h-8 w-8 place-items-center rounded-full bg-[rgba(118,118,128,0.16)] text-text-secondary" aria-label="Close">
          <svg className="h-3.5 w-3.5" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true">
            <path strokeLinecap="round" d="M3 3l8 8M11 3l-8 8" />
          </svg>
        </Drawer.Close>
      </div>

      <div className="mt-4 text-[13px] font-medium text-text-secondary">Value · {displayCurrency}</div>
      <div className="text-[34px] font-extrabold leading-10 tracking-[-0.035em] tabular-nums text-text-primary">
        {isAmountsVisible ? (
          <>
            {amount(integer)}
            <span className="text-[22px] text-text-muted">.{String(fraction).padStart(2, "0")}</span>
          </>
        ) : (
          "••••••"
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-text-secondary">
        <span className="tabular-nums">
          {holding.quantity.toLocaleString("en-US", { maximumFractionDigits: 4 })} at {formatMoney(holding.currentPrice, holding.currency)}
        </span>
        {move !== null ? (
          <span className={`rounded-full px-2 py-0.5 font-bold tabular-nums ${move >= 0 ? "bg-accent-gain-bg text-accent-gain" : "bg-accent-loss-bg text-accent-loss"}`}>
            {move >= 0 ? "▲" : "▼"} {Math.abs(move).toFixed(2)}% today
          </span>
        ) : null}
      </div>

      <div className="mt-4">
        <PriceLine points={visible} loading={history.loading} />
        <div className="mt-2 flex items-center justify-between">
          <div className="e-range" role="radiogroup" aria-label="Chart period">
            {RANGES.map((option) => (
              <button
                key={option.label}
                type="button"
                role="radio"
                aria-checked={range === option.label}
                onClick={() => setRange(option.label)}
                className="!flex-none !min-w-11 !px-3"
              >
                {option.label}
              </button>
            ))}
          </div>
          {rangeChange !== null ? (
            <span className={`text-[13px] font-semibold tabular-nums ${toneClass(rangeChange)}`}>{signedPercent(rangeChange)}</span>
          ) : null}
        </div>
      </div>

      <dl className="mt-3 rounded-[20px] bg-bg-secondary px-4 dark:bg-bg-elevated">
        {rows.map(([label, content], index) => (
          <div key={label} className={`flex h-12 items-center justify-between gap-4 ${index ? "border-t border-border-subtle" : ""}`}>
            <dt className="text-[15px] text-text-secondary">{label}</dt>
            <dd className="text-right text-[15px] font-semibold tabular-nums text-text-primary">{content}</dd>
          </div>
        ))}
      </dl>

      {parts.length > 0 && partsTotal > 0 ? (
        <div className="mt-4">
          <div className="text-[13px] font-medium text-text-secondary">Where the return came from</div>
          <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-bg-elevated">
            {parts.map((part) => (
              <span key={part.label} style={{ width: `${(Math.abs(part.value) / partsTotal) * 100}%`, background: part.color }} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums">
            {parts.map((part) => (
              <span key={part.label} className="flex items-center gap-1.5 text-text-secondary">
                <span className="h-2 w-2 rounded-full" style={{ background: part.color }} aria-hidden="true" />
                {part.label} <span className={toneClass(part.value)}>{signedAmount(convertAed(part.value), isAmountsVisible)}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <Link
          href={`/dashboard/holdings/${encodeURIComponent(holding.id)}`}
          transitionTypes={["nav-forward"]}
          className="app-press grid h-12 place-items-center rounded-2xl bg-accent-violet text-[16px] font-semibold text-white"
        >
          Full details
        </Link>
        <button type="button" onClick={onEdit} className="app-press h-12 rounded-2xl bg-bg-elevated text-[16px] font-semibold text-text-primary">
          Edit
        </button>
      </div>
    </>
  );
}

export default function HoldingSheet({
  holding,
  onClose,
  onEdit,
  transactions,
  totalValueAed,
  inrToAedRate,
  isAmountsVisible,
}: {
  holding: ComputedHolding | null;
  onClose: () => void;
  onEdit: (holding: ComputedHolding) => void;
  transactions: PortfolioTransaction[];
  totalValueAed: number;
  inrToAedRate: number;
  isAmountsVisible: boolean;
}) {
  // Keep the last holding on screen while the sheet slides away.
  const [shown, setShown] = useState(holding);
  if (holding && holding !== shown) setShown(holding);

  // The page behind shrinks back, toward the top of what is on screen.
  useEffect(() => {
    const root = document.documentElement;
    if (!holding) {
      delete root.dataset.sheetOpen;
      return;
    }
    root.style.setProperty("--sheet-origin-y", `${window.scrollY}px`);
    root.dataset.sheetOpen = "true";
    return () => {
      delete root.dataset.sheetOpen;
    };
  }, [holding]);

  return (
    <Drawer.Root
      open={Boolean(holding)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) setShown(null);
      }}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="e-sheet-backdrop" />
        <Drawer.Viewport className="fixed inset-0 z-[60] flex items-end justify-center">
          <Drawer.Popup className="e-sheet">
            <div className="mx-auto mb-3 mt-2 h-[5px] w-9 rounded-full bg-text-muted/40" aria-hidden="true" />
            {shown ? (
              <SheetBody
                holding={shown}
                transactions={transactions}
                totalValueAed={totalValueAed}
                inrToAedRate={inrToAedRate}
                isAmountsVisible={isAmountsVisible}
                onEdit={() => onEdit(shown)}
              />
            ) : null}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
