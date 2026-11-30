"use client";

import DashboardPullToRefreshIndicator from "@/components/dashboard/DashboardPullToRefreshIndicator";
import DashboardSectorsContent from "@/components/dashboard/DashboardSectorsContent";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";

export default function DashboardSectorsPage() {
  const {
    mounted,
    isAmountsVisible,
    isRefreshing,
    isPullRefreshing,
    pullDistance,
    computedHoldings,
    cash,
    activityEngineReady,
  } = useDashboardStateContext();

  if (!mounted || !activityEngineReady) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-[28rem] rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <DashboardPullToRefreshIndicator
        pullDistance={pullDistance}
        isPullRefreshing={isPullRefreshing}
        isRefreshing={isRefreshing}
      />

      <DashboardSectorsContent
        holdings={computedHoldings}
        cashAed={cash.totalCashAed}
        isAmountsVisible={isAmountsVisible}
      />
    </div>
  );
}
