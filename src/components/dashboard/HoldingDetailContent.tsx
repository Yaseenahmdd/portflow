"use client";

import { useMemo, useState, type ReactNode } from "react";
import AssetLogo from "@/components/AssetLogo";
import HoldingPriceChart from "@/components/HoldingPriceChart";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import { useBenchmarkHistory } from "@/hooks/useBenchmarkHistory";
import { useHoldingNews, useHoldingPriceHistory } from "@/hooks/useHoldingMarketData";
import { useHoldingsEarnings } from "@/hooks/useHoldingsEarnings";
import { BENCHMARKS } from "@/lib/benchmarks";
import type { ComputedHolding } from "@/lib/constants";
import { daysUntil, formatDaysUntil, formatEarningsDate, formatEps, getEarningsSymbol, localToday, toneClass } from "@/lib/earnings";
import {
  buildHoldingPriceSeries,
  getBuyPerformance,
  getFirstPurchaseDate,
  getHoldingIndexReturn,
  getHoldingReturn,
  getHoldingTransactions,
  getNewsSymbol,
} from "@/lib/holding-performance";
import { addDays } from "@/lib/mcp/periods";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import { getTransactionAmount, TRANSACTION_TYPE_LABELS, type PortfolioTransaction } from "@/lib/transactions";
import { formatMoney, formatOrMask, formatQuoteAge, timeAgo } from "@/lib/utils";

function formatQuantity(quantity: number) {
  return quantity.toLocaleString("en-US", { maximumFractionDigits: quantity < 1 ? 7 : 4 });
}

function formatDay(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function formatPercent(value: number) {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}%`;
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-4 min-w-0 break-inside-avoid e-card p-[18px] lg:mb-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-text-primary">{title}</h2>
        {aside ? <span className="shrink-0 text-[13px] text-text-secondary">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-[15px] text-text-secondary">{label}</dt>
      <dd className="min-w-0 break-words text-right text-[15px] font-semibold tabular-nums text-text-primary">{children}</dd>
    </div>
  );
}

const ROWS = "mt-3 divide-y divide-border-subtle";

export default function HoldingDetailContent({ holding, transactions, totalValueAed, inrToAedRate, isAmountsVisible }: {
  holding: ComputedHolding;
  transactions: PortfolioTransaction[];
  totalValueAed: number;
  inrToAedRate: number;
  isAmountsVisible: boolean;
}) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const [today] = useState(() => getDubaiDateKey(new Date()));
  const isOpen = holding.quantity > 0;

  const activity = useMemo(() => getHoldingTransactions(holding, transactions), [holding, transactions]);
  const result = useMemo(() => getHoldingReturn(holding, activity, inrToAedRate), [activity, holding, inrToAedRate]);
  const buys = useMemo(() => getBuyPerformance(holding, activity, inrToAedRate), [activity, holding, inrToAedRate]);
  const firstPurchase = getFirstPurchaseDate(activity);
  const yearAgo = addDays(today, -365);
  const chartStart = firstPurchase && firstPurchase < yearAgo ? addDays(firstPurchase, -30) : yearAgo;
  const history = useHoldingPriceHistory(holding, chartStart);
  const pricePoints = useMemo(
    () => buildHoldingPriceSeries(history.data ?? [], activity, today, holding.currentPrice),
    [activity, history.data, holding.currentPrice, today]
  );

  // A week earlier, so a weekend purchase still has a price to buy at.
  const indexStart = firstPurchase ? addDays(firstPurchase, -7) : undefined;
  const sp500 = useBenchmarkHistory("sp500", indexStart, today);
  const nasdaq100 = useBenchmarkHistory("nasdaq100", indexStart, today);
  const nifty50 = useBenchmarkHistory("nifty50", indexStart, today);
  const indexHistories = { sp500, nasdaq100, nifty50 };
  const comparisons = BENCHMARKS.map(({ id, name }) => {
    const { points, loading, error } = indexHistories[id];
    const index = points.length ? getHoldingIndexReturn(holding, activity, points, inrToAedRate, today) : null;
    return { id, name, loading, error, index, loaded: points.length > 0 };
  });
  const cannotCompare = !firstPurchase || comparisons.some(({ loaded, index }) => loaded && !index);

  const earningsSymbol = getEarningsSymbol(holding);
  const earnings = useHoldingsEarnings(earningsSymbol ? [earningsSymbol] : []);
  const upcoming = earningsSymbol ? earnings.data[earningsSymbol]?.upcoming : null;
  const news = useHoldingNews(getNewsSymbol(holding));
  const entries = [...activity].sort((a, b) => b.date.localeCompare(a.date));

  const signed = (valueAed: number) => {
    const text = formatOrMask(Math.abs(convertAed(valueAed)), displayCurrency, isAmountsVisible);
    return `${valueAed > 0 ? "+" : valueAed < 0 ? "−" : ""}${text}`;
  };
  const money = (valueAed: number) => formatOrMask(convertAed(valueAed), displayCurrency, isAmountsVisible);

  const details = [
    ["Type", holding.assetClass],
    ["Geography", holding.geography],
    ["Sector", holding.sector],
    ["Risk", holding.risk],
    ["Currency", holding.currency],
    ["Scheme code", holding.schemeCode],
    ["Price updated", formatQuoteAge(holding)],
  ].filter(([, value]) => value);

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="e-card p-[18px]">
        <div className="flex items-center gap-3">
          <AssetLogo holding={holding} size={48} />
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-bold leading-7 text-text-primary">{holding.assetName}</h1>
            <p className="truncate text-[13px] text-text-secondary">
              {[holding.ticker, holding.assetClass, holding.geography, holding.platform].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <div>
            <div className="text-[13px] font-medium text-text-secondary">Value · {displayCurrency}</div>
            <div className="text-[34px] font-extrabold leading-10 tracking-[-0.035em] tabular-nums text-text-primary">
              {money(holding.currentValueAed).replace(/^(AED|\$)\s*/, "")}
            </div>
            <div className="mt-0.5 text-[13px] tabular-nums text-text-secondary">
              {formatQuantity(holding.quantity)} at {formatMoney(holding.currentPrice, holding.currency)}
            </div>
          </div>
          {holding.dayGainPct === null ? (
            <span className="text-[13px] text-text-muted">No daily change</span>
          ) : (
            <span className={`rounded-full px-3 py-1 text-[14px] font-bold tabular-nums ${holding.dayGainPct >= 0 ? "bg-accent-gain-bg text-accent-gain" : "bg-accent-loss-bg text-accent-loss"}`}>
              {holding.dayGainPct >= 0 ? "▲" : "▼"} {Math.abs(holding.dayGainPct).toFixed(2)}% today
              {holding.priceSession === "pre-market" ? <span className="font-medium opacity-70"> · pre-market</span> : null}
            </span>
          )}
        </div>
      </header>

      <HoldingPriceChart points={pricePoints} averagePrice={isOpen ? holding.avgBuyPrice : 0} currency={holding.currency} loading={history.loading} />

      <div className="lg:columns-2 lg:gap-5">
        <Card title="Total return">
          <div className={`mt-2 text-[28px] font-extrabold tracking-[-0.03em] tabular-nums ${toneClass(result.totalAed)}`}>
            {signed(result.totalAed)}
            {result.percent !== null ? <span className="ml-2 text-sm">{formatPercent(result.percent)}</span> : null}
          </div>
          <dl className={ROWS}>
            <Row label="Still held"><span className={toneClass(result.unrealizedAed)}>{signed(result.unrealizedAed)}</span></Row>
            <Row label="From sales"><span className={toneClass(result.realizedAed)}>{signed(result.realizedAed)}</span></Row>
            <Row label="Dividends"><span className={toneClass(result.dividendsAed)}>{signed(result.dividendsAed)}</span></Row>
            {result.feesAed ? <Row label="Fees"><span className="text-accent-loss">{signed(-result.feesAed)}</span></Row> : null}
          </dl>
          {result.reviewCount ? (
            <p className="mt-2 text-xs leading-5 text-text-muted">
              {result.reviewCount} Activity {result.reviewCount === 1 ? "entry needs" : "entries need"} checking, so this may be incomplete.
            </p>
          ) : null}
        </Card>

        <Card title="Same money in an index">
          {cannotCompare ? (
            <p className="mt-3 text-[13px] leading-6 text-text-secondary">
              Some purchases have no date, so there’s nothing fair to compare with. Add them in Activity to see this.
            </p>
          ) : (
            <dl className={ROWS}>
              <Row label={<span className="font-semibold text-text-primary">This holding</span>}>
                <span className={`font-semibold ${toneClass(result.totalAed)}`}>
                  {signed(result.totalAed)}{result.percent !== null ? ` (${formatPercent(result.percent)})` : ""}
                </span>
              </Row>
              {comparisons.map(({ id, name, loading, error, index }) => (
                <Row key={id} label={name}>
                  {index ? (
                    <>
                      <span className={toneClass(index.gainAed)}>{signed(index.gainAed)} ({formatPercent(index.returnPercent)})</span>
                      <span className="mt-0.5 block font-sans text-xs text-text-muted">
                        You’re {money(Math.abs(result.totalAed - index.gainAed))} {result.totalAed >= index.gainAed ? "ahead" : "behind"}
                      </span>
                    </>
                  ) : (
                    <span className="font-sans text-text-muted">{loading ? "Loading…" : error ? "Unavailable right now" : "No data"}</span>
                  )}
                </Row>
              ))}
            </dl>
          )}
        </Card>

        <Card title="Your position" aside={isOpen ? undefined : "Fully sold"}>
          <dl className={ROWS}>
            <Row label="Value">{money(holding.currentValueAed)}</Row>
            <Row label="Invested">{money(holding.investedAmountAed)}</Row>
            <Row label="Quantity">{formatQuantity(holding.quantity)}</Row>
            {isOpen ? <Row label="Average price">{formatMoney(holding.avgBuyPrice, holding.currency)}</Row> : null}
            <Row label="Share of portfolio value">
              {totalValueAed > 0 ? `${((holding.currentValueAed / totalValueAed) * 100).toFixed(1)}%` : "—"}
            </Row>
          </dl>
        </Card>

        <Card title="Activity">
          {entries.length ? (
            <ul className={`${ROWS} max-h-96 overflow-y-auto`}>
              {entries.map((entry) => {
                const buy = buys.get(entry.id);
                const isTrade = entry.type === "buy" || entry.type === "sell";
                return (
                  <li key={entry.id} className="flex items-baseline justify-between gap-4 py-2.5">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-text-primary">
                        {TRANSACTION_TYPE_LABELS[entry.type]}
                        {isTrade ? (
                          <span className="ml-1.5 font-mono text-xs font-normal tabular-nums text-text-muted">
                            {formatQuantity(entry.quantity || 0)} × {formatMoney(entry.price || 0, entry.currency)}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-xs text-text-muted">
                        {formatDay(entry.date)}
                        {buy?.soldShare ? (buy.soldShare === 1 ? " · Sold" : ` · ${Math.round(buy.soldShare * 100)}% sold`) : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[13px] tabular-nums text-text-primary">
                      {entry.type === "split" ? `${entry.splitRatio}-for-1` : formatOrMask(getTransactionAmount(entry), entry.currency, isAmountsVisible)}
                      {buy ? (
                        <div className={`mt-0.5 text-xs ${toneClass(buy.gainAed)}`}>
                          {signed(buy.gainAed)} ({formatPercent(buy.percent)})
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] text-text-secondary">Nothing recorded for this holding yet.</p>
          )}
        </Card>

        {upcoming ? (
          <Card title="Next earnings" aside={upcoming.status === "confirmed" ? "Confirmed" : "Estimated date"}>
            <p className="mt-3 text-base font-semibold text-text-primary">
              {formatEarningsDate(upcoming.date)}
              <span className="ml-2 text-[13px] font-normal text-text-muted">{formatDaysUntil(daysUntil(upcoming.date, localToday()))}</span>
            </p>
            {upcoming.consensusEps !== undefined ? (
              <dl className={ROWS}>
                <Row label="Expected earnings per share">{formatEps(upcoming.consensusEps)}</Row>
                {upcoming.lastYearEps !== undefined ? <Row label="Same quarter last year">{formatEps(upcoming.lastYearEps)}</Row> : null}
              </dl>
            ) : null}
          </Card>
        ) : null}

        {news.data?.length ? (
          <Card title="News">
            <ul className={ROWS}>
              {news.data.map((headline) => (
                <li key={headline.url} className="py-2.5">
                  <a href={headline.url} target="_blank" rel="noopener noreferrer" className="block text-sm leading-snug text-text-primary hover:text-accent-violet hover:underline">
                    {headline.title}
                  </a>
                  {headline.publishedAt ? <span className="mt-0.5 block text-[11px] text-text-muted">{timeAgo(headline.publishedAt)}</span> : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <Card title="Details">
          <dl className={ROWS}>
            {details.map(([label, value]) => (
              <Row key={label} label={label}><span className="font-sans">{value}</span></Row>
            ))}
          </dl>
          {holding.notes.trim() ? (
            <p className="mt-3 whitespace-pre-wrap border-t border-border-subtle pt-3 text-[13px] leading-6 text-text-secondary">{holding.notes.trim()}</p>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
