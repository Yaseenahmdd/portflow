"use client";

import Link from "next/link";
import { use } from "react";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import HoldingActions from "@/components/dashboard/HoldingActions";
import HoldingDetailContent from "@/components/dashboard/HoldingDetailContent";

export default function HoldingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { mounted, activityEngineReady, computedHoldings, transactions, summary, inrToAedRate, isAmountsVisible } =
    useDashboardStateContext();

  if (!mounted || !activityEngineReady) {
    return <div className="skeleton h-[28rem] rounded-2xl" />;
  }

  const holding = computedHoldings.find((item) => item.id === id);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Link href="/dashboard/holdings" className="-ml-1 inline-flex min-h-11 items-center gap-1 text-[13px] font-medium text-text-secondary hover:text-text-primary">
          <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m12 5-5 5 5 5" />
          </svg>
          Holdings
        </Link>
        {holding ? <HoldingActions key={holding.id} holding={holding} /> : null}
      </div>
      {holding ? (
        <HoldingDetailContent
          key={holding.id}
          holding={holding}
          transactions={transactions}
          totalValueAed={summary.totalValue}
          inrToAedRate={inrToAedRate}
          isAmountsVisible={isAmountsVisible}
        />
      ) : (
        <p className="rounded-xl border border-border-default bg-bg-card p-6 text-sm text-text-secondary">This holding no longer exists.</p>
      )}
    </div>
  );
}
