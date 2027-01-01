"use client";

import Link from "next/link";
import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { useMemo } from "react";
import type { AssetClass, ComputedHolding } from "@/lib/constants";
import { CLASS_LABELS, classColor, holdingClass } from "@/lib/asset-visuals";
import { useElementSize } from "@/hooks/useElementSize";
import { percent } from "./format";

type Slice = { key: AssetClass; label: string; value: number; color: string };

export default function AllocationTreemap({ holdings }: { holdings: ComputedHolding[] }) {
  // The tiles fill whatever room the card has: 140px on phones, taller in the
  // desktop bento where the card matches the net worth card's height.
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();

  const slices = useMemo<Slice[]>(() => {
    const totals = new Map<AssetClass, number>();
    for (const holding of holdings) {
      if (holding.currentValueAed <= 0) continue;
      const key = holdingClass(holding);
      totals.set(key, (totals.get(key) ?? 0) + holding.currentValueAed);
    }
    return [...totals.entries()]
      .map(([key, value]) => ({ key, label: CLASS_LABELS[key] ?? key, value, color: classColor(key) }))
      .sort((a, b) => b.value - a.value);
  }, [holdings]);

  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  const tiles = useMemo(() => {
    if (!width || !height || !total) return [];
    const root = hierarchy<{ children?: Slice[] } | Slice>({ children: slices })
      .sum((node) => ("value" in node ? node.value : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    treemap<{ children?: Slice[] } | Slice>().tile(treemapSquarify.ratio(1.2)).size([width, height]).round(false)(root);
    return root.leaves().map((leaf) => {
      const node = leaf as typeof leaf & { x0: number; x1: number; y0: number; y1: number };
      return { slice: leaf.data as Slice, x: node.x0, y: node.y0, w: node.x1 - node.x0, h: node.y1 - node.y0 };
    });
  }, [height, slices, total, width]);

  const fitsLabel = (w: number, h: number) => w >= 40 && h >= 30;
  // Slices too small to hold their own label are named underneath instead.
  const unlabelled = tiles.filter((tile) => !fitsLabel(tile.w, tile.h)).map((tile) => tile.slice);


  return (
    <section aria-label="Allocation" className="e-card flex h-full flex-col px-[18px] pb-4 pt-3.5">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-semibold text-text-primary">Allocation</h2>
        <Link href="/dashboard/holdings" className="text-[15px] text-accent">
          By class ›
        </Link>
      </div>
      <div ref={ref} className="relative mt-2.5 min-h-[140px] flex-1">
        {total === 0 ? (
          <div className="grid h-full place-items-center rounded-xl border border-dashed border-border-default text-[13px] text-text-muted">
            Add holdings to see your allocation
          </div>
        ) : (
          tiles.map(({ slice, x, y, w, h }) => {
            const share = (slice.value / total) * 100;
            const roomy = w >= 64 && h >= 44;
            return (
              <div
                key={slice.key}
                className="absolute p-[1.5px]"
                style={{ left: x, top: y, width: w, height: h }}
                title={`${slice.label} ${percent(share)}`}
              >
                <div
                  className="h-full w-full overflow-hidden rounded-xl text-[#1a1714]"
                  style={{ background: slice.color, padding: roomy ? "10px 11px" : "6px 7px" }}
                >
                  {fitsLabel(w, h) ? (
                    <>
                      <div className={`truncate font-bold ${roomy ? "text-[14px]" : "text-[12px]"}`}>{slice.label}</div>
                      <div className="text-[12px] font-semibold tabular-nums opacity-80">{percent(share)}</div>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
      {unlabelled.length ? (
        <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[12px] text-text-secondary" aria-hidden="true">
          {unlabelled.map((slice) => (
            <span key={slice.key} className="inline-flex items-center gap-1.5 tabular-nums">
              <span className="h-2 w-2 rounded-[3px]" style={{ background: slice.color }} />
              {slice.label} {percent((slice.value / total) * 100)}
            </span>
          ))}
        </div>
      ) : null}
      {/* Screen readers get the same numbers as a list. */}
      <ul className="sr-only">
        {slices.map((slice) => (
          <li key={slice.key}>
            {slice.label} {total ? percent((slice.value / total) * 100) : ""}
          </li>
        ))}
      </ul>
    </section>
  );
}
