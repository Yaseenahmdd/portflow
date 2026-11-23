"use client";

import { useState } from "react";
import HoldingDetailsModal from "@/components/HoldingDetailsModal";
import HoldingModal from "@/components/HoldingModal";
import DashboardHoldingsContent from "@/components/dashboard/DashboardHoldingsContent";
import DashboardPullToRefreshIndicator from "@/components/dashboard/DashboardPullToRefreshIndicator";
import DashboardRefreshNotices from "@/components/dashboard/DashboardRefreshNotices";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import type { Holding } from "@/lib/constants";
import { downloadPositionsWorkbook } from "@/lib/positions-export";

export default function DashboardHoldingsPage() {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<Holding | null>(null);
  const [viewingHolding, setViewingHolding] = useState<Holding | null>(null);
  const {
    mounted,
    inrToAedRate,
    isAmountsVisible,
    isRefreshing,
    isPullRefreshing,
    pullDistance,
    refreshFailures,
    refreshError,
    computedHoldings,
    transactions,
    activityEngineReady,
    activityManagedHoldingIds,
    saveHolding,
    deleteHolding,
    updatePrice,
  } = useDashboardStateContext();

  // Fully sold positions stay in the store (their Activity entries link to them)
  // but are not shown as open positions.
  const openHoldings = computedHoldings.filter((holding) => holding.quantity > 0);

  const handleDeleteHolding = (holdingId: string) => {
    if (transactions.some((transaction) => transaction.holdingId === holdingId)) {
      window.alert("Delete this holding's Activity entries first. Its position is managed by Activity.");
      return;
    }
    deleteHolding(holdingId);
  };

  const handleSaveHolding = (holding: Holding) => {
    saveHolding(holding);
    setModalOpen(false);
    setEditingHolding(null);
  };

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

      <div className="space-y-4 sm:space-y-6">
        <DashboardRefreshNotices refreshError={refreshError} refreshFailures={refreshFailures} />

        <DashboardHoldingsContent
          holdings={openHoldings}
          isAmountsVisible={isAmountsVisible}
          onView={setViewingHolding}
          onEdit={(holding) => {
            setEditingHolding(holding);
            setModalOpen(true);
          }}
          onDelete={handleDeleteHolding}
          onPriceUpdate={updatePrice}
          onAddHolding={() => {
            setEditingHolding(null);
            setModalOpen(true);
          }}
          onExport={() => {
            downloadPositionsWorkbook(openHoldings, inrToAedRate).catch((error) => {
              window.alert(error instanceof Error ? error.message : "Failed to export holdings");
            });
          }}
        />
      </div>

      {modalOpen && (
        <HoldingModal
          holding={editingHolding}
          inrToAedRate={inrToAedRate}
          activityManaged={Boolean(
            editingHolding && activityManagedHoldingIds.includes(editingHolding.id)
          )}
          onSave={handleSaveHolding}
          onClose={() => {
            setModalOpen(false);
            setEditingHolding(null);
          }}
        />
      )}

      {viewingHolding && (
        <HoldingDetailsModal
          holding={viewingHolding}
          inrToAedRate={inrToAedRate}
          onClose={() => setViewingHolding(null)}
        />
      )}
    </div>
  );
}
