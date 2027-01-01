"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PieChart, Pie, Cell, Tooltip } from "recharts";
import type { AssetClass, ComputedHolding } from "@/lib/constants";
import { CLASS_COLORS, REGION_COLORS, seriesColor } from "@/lib/asset-visuals";
import MeasuredChart from "@/components/MeasuredChart";
import { formatMoney, getAllocation } from "@/lib/utils";

interface Props {
  holdings: ComputedHolding[];
  totalValue: number;
  totalInvested: number;
  displayCurrency: "AED" | "USD";
  displayRate: number;
}

export default function AllocationCharts({ holdings, totalValue, totalInvested, displayCurrency, displayRate }: Props) {
  const [mobileChartIndex, setMobileChartIndex] = useState(0);
  const [categoryMetric, setCategoryMetric] = useState<"current" | "invested">("current");
  const mobileTrackRef = useRef<HTMLDivElement | null>(null);
  const mobileCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const byPlatform = getAllocation(holdings, "platform", totalValue);
  const byAssetClass = getAllocation(
    holdings,
    ({ allocationClass, assetClass }) => {
      const category = allocationClass ?? assetClass;
      return category === "ETFs" || category === "Mutual Funds" ? "Index" : category;
    },
    categoryMetric === "invested" ? totalInvested : totalValue,
    categoryMetric === "invested" ? "investedAmountAed" : "currentValueAed",
  );
  const byGeography = getAllocation(holdings, "geography", totalValue);

  const platformColorMap = useMemo(
    () => new Map(byPlatform.map((item, index) => [item.label, seriesColor(index)])),
    [byPlatform]
  );

  const assetClassColorMap = useMemo(
    () =>
      new Map(
        byAssetClass.map((item, index) => [
          item.label,
          item.label === "Index" ? CLASS_COLORS.ETFs : CLASS_COLORS[item.label as AssetClass] ?? seriesColor(index),
        ])
      ),
    [byAssetClass]
  );

  const geographyColorMap = useMemo(
    () => new Map(byGeography.map((item, index) => [item.label, REGION_COLORS[item.label] ?? seriesColor(index)])),
    [byGeography]
  );

  const chartCards = [
    { title: "By platform", items: byPlatform, colorMap: platformColorMap },
    {
      title: "By category",
      items: byAssetClass,
      colorMap: assetClassColorMap,
      metric: categoryMetric,
      onMetricChange: setCategoryMetric,
    },
    { title: "By geography", items: byGeography, colorMap: geographyColorMap },
  ];

  const activeMobileChart = chartCards[mobileChartIndex] ?? chartCards[0];

  function scrollToMobileChart(index: number) {
    const nextIndex = (index + chartCards.length) % chartCards.length;
    const nextCard = mobileCardRefs.current[nextIndex];

    if (!nextCard) {
      setMobileChartIndex(nextIndex);
      return;
    }

    nextCard.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "nearest",
    });
    setMobileChartIndex(nextIndex);
  }

  useEffect(() => {
    const track = mobileTrackRef.current;

    if (!track) {
      return;
    }

    let frameId = 0;

    const syncChartIndex = () => {
      frameId = 0;

      const nearestIndex = mobileCardRefs.current.reduce((bestIndex, card, index) => {
        if (!card) {
          return bestIndex;
        }

        const distance = Math.abs(card.offsetLeft - track.scrollLeft);
        const bestCard = mobileCardRefs.current[bestIndex];
        const bestDistance = bestCard ? Math.abs(bestCard.offsetLeft - track.scrollLeft) : Number.POSITIVE_INFINITY;

        return distance < bestDistance ? index : bestIndex;
      }, 0);

      setMobileChartIndex((current) => (current === nearestIndex ? current : nearestIndex));
    };

    const handleScroll = () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
      }

      frameId = requestAnimationFrame(syncChartIndex);
    };

    track.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      track.removeEventListener("scroll", handleScroll);
      if (frameId) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [chartCards.length]);

  return (
    <section>
      <div className="sm:hidden">
        <div className="relative">
          <div
            ref={mobileTrackRef}
            data-dashboard-swipe-lock="true"
            className="flex items-stretch snap-x snap-mandatory overflow-x-auto scroll-smooth"
            style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
            aria-label={`${activeMobileChart.title} chart`}
          >
            {chartCards.map((chart, index) => (
              <div
                key={chart.title}
                ref={(node) => {
                  mobileCardRefs.current[index] = node;
                }}
                className="w-full shrink-0 snap-center"
              >
                <div className="h-full px-1">
                  <PieAllocationCard
                    title={chart.title}
                    items={chart.items}
                    colorMap={chart.colorMap}
                    displayCurrency={displayCurrency}
                    displayRate={displayRate}
                    metric={chart.metric}
                    onMetricChange={chart.onMetricChange}
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => { scrollToMobileChart(mobileChartIndex - 1); }}
            className="absolute left-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border shadow-sm"
            style={{
              borderColor: "var(--color-border-default)",
              backgroundColor: "var(--color-bg-card)",
              color: "var(--color-text-secondary)",
            }}
            aria-label="Show previous chart"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => { scrollToMobileChart(mobileChartIndex + 1); }}
            className="absolute right-2 top-1/2 z-10 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border shadow-sm"
            style={{
              borderColor: "var(--color-border-default)",
              backgroundColor: "var(--color-bg-card)",
              color: "var(--color-text-secondary)",
            }}
            aria-label="Show next chart"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>

        <div className="mt-3 flex justify-center">
          <div className="flex items-center gap-1.5">
            {chartCards.map((chart, index) => (
              <button
                key={chart.title}
                type="button"
                onClick={() => { scrollToMobileChart(index); }}
                className={`h-2 rounded-full transition-all ${index === mobileChartIndex ? "w-5 bg-text-secondary" : "w-2 bg-border-default"}`}
                aria-label={`Show ${chart.title} chart`}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="hidden gap-4 sm:grid sm:grid-cols-2 xl:grid-cols-3">
        {chartCards.map((chart) => (
          <PieAllocationCard
            key={chart.title}
            title={chart.title}
            items={chart.items}
            colorMap={chart.colorMap}
            displayCurrency={displayCurrency}
            displayRate={displayRate}
            metric={chart.metric}
            onMetricChange={chart.onMetricChange}
          />
        ))}
      </div>
    </section>
  );
}

function PieAllocationCard({
  title,
  items,
  colorMap,
  displayCurrency,
  displayRate,
  metric,
  onMetricChange,
}: {
  title: string;
  items: { label: string; value: number; weight: number }[];
  colorMap: Map<string, string>;
  displayCurrency: "AED" | "USD";
  displayRate: number;
  metric?: "current" | "invested";
  onMetricChange?: (metric: "current" | "invested") => void;
}) {
  const showMetricToggle = title === "By category" && metric && onMetricChange;

  return (
    <div
      className="dashboard-card flex h-full flex-col overflow-hidden rounded-xl border p-5"
      style={{
        backgroundColor: "var(--color-bg-card)",
        borderColor: "var(--color-border-default)",
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-text-primary">{title}</h2>
        </div>
        {showMetricToggle ? (
          <button
            type="button"
            onClick={() => onMetricChange(metric === "current" ? "invested" : "current")}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border transition-colors"
            aria-label={
              metric === "current"
                ? "Switch category allocation to invested value"
                : "Switch category allocation to current value"
            }
            title={
              metric === "current"
                ? "Show invested allocation"
                : "Show current allocation"
            }
            style={{
              borderColor: "var(--color-border-subtle)",
              backgroundColor: "var(--color-bg-secondary)",
              color: "var(--color-text-secondary)",
            }}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 3l4 4-4 4" />
              <path d="M3 7h18" />
              <path d="M7 21l-4-4 4-4" />
              <path d="M21 17H3" />
            </svg>
          </button>
        ) : null}
      </div>
      {items.length ? (
        <>
          <div className="mt-3 h-40 w-full min-h-0 min-w-0 sm:h-44">
            <MeasuredChart className="h-full w-full min-h-0 min-w-0">
              {({ width, height }) => (
              <PieChart width={width} height={height}>
                <Pie data={items} dataKey="value" nameKey="label" innerRadius={34} outerRadius={56} paddingAngle={2} stroke="var(--color-bg-card)" strokeWidth={2}>
                  {items.map((item) => (
                    <Cell key={item.label} fill={colorMap.get(item.label) ?? "var(--color-text-muted)"} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "var(--color-bg-card)",
                    border: "1px solid var(--color-border-default)",
                    borderRadius: "0.75rem",
                    color: "var(--color-text-primary)",
                    fontSize: "12px",
                    boxShadow: "0 8px 24px rgb(0 0 0 / 0.12)",
                  }}
                  formatter={(value) => formatMoney(Number(value) * displayRate, displayCurrency)}
                />
              </PieChart>
              )}
            </MeasuredChart>
          </div>
          <div className="mt-2 space-y-1.5">
            {items.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 py-2 text-[13px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border"
                    style={{
                      backgroundColor: colorMap.get(item.label) ?? "var(--color-text-muted)",
                      borderColor: "transparent",
                    }}
                  />
                  <span style={{ color: "var(--color-text-primary)" }} className="truncate">
                    {item.label}
                  </span>
                </div>
                <span style={{ color: "var(--color-text-muted)" }} className="shrink-0">
                  {item.weight.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="mt-4 flex min-h-28 flex-1 items-center justify-center rounded-lg border border-dashed border-border-default bg-bg-elevated/60 p-4 text-center text-sm text-text-muted">
          Add holdings to reveal this exposure.
        </div>
      )}
    </div>
  );
}
