"use client";

/**
 * Standalone sector pie chart with a compact legend underneath.
 * Extracted from Portflow's SectorAllocationReport.
 *
 * Dependencies: react, recharts. No Tailwind or project tokens required.
 *
 * Usage:
 *   <SectorPie
 *     data={[{ label: "Technology", value: 120000 }, { label: "Energy", value: 45000 }]}
 *     formatValue={(v) => `$${v.toLocaleString()}`}
 *   />
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Cell, Pie, PieChart, Tooltip } from "recharts";

export interface SectorSlice {
  label: string;
  value: number;
}

export const DEFAULT_SECTOR_COLORS = [
  "#527ca6", "#539b8a", "#c79a49", "#9984b7",
  "#c87d79", "#6f9ead", "#8c9b60", "#ac809d",
];

export interface SectorPieProps {
  data: SectorSlice[];
  /** Formats values in the tooltip. Defaults to locale number formatting. */
  formatValue?: (value: number) => string;
  colors?: string[];
  /** Chart height in px (legend is extra). Default 250. */
  height?: number;
  showLegend?: boolean;
  emptyMessage?: string;
  /** Slice border colour; set to your card background. */
  strokeColor?: string;
  className?: string;
  style?: CSSProperties;
}

export default function SectorPie({
  data,
  formatValue = (value) => value.toLocaleString(),
  colors = DEFAULT_SECTOR_COLORS,
  height = 250,
  showLegend = true,
  emptyMessage = "No sector data.",
  strokeColor = "var(--sector-pie-bg, #ffffff)",
  className,
  style,
}: SectorPieProps) {
  // Pie shows positive values only (e.g. borrowings are excluded).
  const slices = useMemo(() => data.filter((row) => row.value > 0), [data]);
  const total = useMemo(() => slices.reduce((sum, row) => sum + row.value, 0), [slices]);
  const pct = (value: number) => (total > 0 ? `${((value / total) * 100).toFixed(2)}%` : "—");

  if (slices.length === 0) {
    return (
      <div className={className} style={{ padding: 32, textAlign: "center", fontSize: 13, opacity: 0.6, ...style }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={className} style={style}>
      <div role="img" aria-label={`Sector allocation: ${slices.map((row) => `${row.label} ${pct(row.value)}`).join(", ")}`}>
        <Measured height={height}>
          {({ width, height: h }) => (
            <PieChart width={width} height={h}>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="50%"
                outerRadius={Math.max(0, Math.min(width / 2 - 16, h / 2 - 8))}
                stroke={strokeColor}
                strokeWidth={2}
                isAnimationActive={false}
              >
                {slices.map((row, index) => (
                  <Cell key={row.label} fill={colors[index % colors.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) => `${formatValue(Number(value))} (${pct(Number(value))})`}
                contentStyle={{
                  backgroundColor: "var(--sector-pie-bg, #ffffff)",
                  borderColor: "var(--sector-pie-border, #e5e7eb)",
                  borderRadius: 8,
                  color: "var(--sector-pie-text, #111827)",
                  fontSize: 12,
                }}
                itemStyle={{ color: "var(--sector-pie-text, #111827)" }}
              />
            </PieChart>
          )}
        </Measured>
      </div>

      {showLegend ? (
        <ul
          aria-hidden="true"
          style={{
            listStyle: "none",
            margin: "12px 0 0",
            padding: 0,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            columnGap: 16,
            rowGap: 6,
            fontSize: 11,
            lineHeight: "16px",
            color: "var(--sector-pie-muted, #6b7280)",
          }}
        >
          {slices.map((row, index) => (
            <li key={row.label} style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
              <span style={{ width: 8, height: 8, flexShrink: 0, backgroundColor: colors[index % colors.length] }} />
              <span>{row.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Renders children only once the container has a measured size (avoids recharts SSR/0-width issues). */
function Measured({ height, children }: { height: number; children: (size: { width: number; height: number }) => ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const width = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      setSize((cur) => (cur.width === width && cur.height === h ? cur : { width, height: h }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} style={{ width: "100%", minWidth: 0, height }}>
      {size.width > 0 && size.height > 0 ? children(size) : null}
    </div>
  );
}
