"use client";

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
    <div className="space-y-3 lg:space-y-4">
      {/* The top bar already has the back link. */}
      {holding ? (
        <div className="flex justify-end">
          <HoldingActions key={holding.id} holding={holding} />
        </div>
      ) : null}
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
        <p className="e-card p-6 text-sm text-text-secondary">This holding no longer exists.</p>
      )}
    </div>
  );
}
