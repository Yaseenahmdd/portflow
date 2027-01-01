"use client";

import Link from "next/link";
import AssetLogo from "@/components/AssetLogo";
import type { ComputedHolding } from "@/lib/constants";
import { CLASS_LABELS, holdingClass } from "@/lib/asset-visuals";
import { signedAmount, toneClass } from "./format";

export default function TopMovers({
  holdings,
  convert,
  isAmountsVisible,
  limit = 4,
}: {
  holdings: ComputedHolding[];
  convert: (aed: number) => number;
  isAmountsVisible: boolean;
  limit?: number;
}) {
  const movers = holdings
    .filter(
      (holding) =>
        holding.hasDayGain && holding.quantity > 0 && holding.assetClass !== "Cash" && Boolean(holding.dayGainPct)
    )
    .sort((a, b) => Math.abs(b.dayGainAed) - Math.abs(a.dayGainAed))
    .slice(0, limit);

  return (
    <section aria-label="Today's movers" className="h-full">
      <div className="mb-1.5 flex items-baseline justify-between px-4">
        <h2 className="text-[17px] font-semibold text-text-primary">Today&rsquo;s movers</h2>
        <Link href="/dashboard/holdings" className="text-[15px] text-accent">
          See all
        </Link>
      </div>
      <div className="e-card px-4">
        {movers.length === 0 ? (
          <p className="py-5 text-center text-[14px] text-text-muted">No price moves yet today.</p>
        ) : (
          movers.map((holding, index) => {
            const up = (holding.dayGainPct ?? 0) >= 0;
            return (
              <Link
                key={holding.id}
                href={`/dashboard/holdings/${encodeURIComponent(holding.id)}`}
                transitionTypes={["nav-forward"]}
                className={`app-press flex h-[58px] items-center gap-3 ${index ? "border-t border-border-subtle" : ""}`}
              >
                <AssetLogo holding={holding} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold text-text-primary">{holding.assetName}</span>
                  <span className="block truncate text-[13px] text-text-secondary">
                    {CLASS_LABELS[holdingClass(holding)]} · {holding.platform}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  <span className={`block text-[16px] font-semibold ${toneClass(holding.dayGainPct)}`}>
                    {up ? "▲" : "▼"} {Math.abs(holding.dayGainPct ?? 0).toFixed(2)}%
                  </span>
                  <span className="block text-[13px] text-text-secondary">
                    {signedAmount(convert(holding.dayGainAed), isAmountsVisible)}
                  </span>
                </span>
              </Link>
            );
          })
        )}
      </div>
    </section>
  );
}
