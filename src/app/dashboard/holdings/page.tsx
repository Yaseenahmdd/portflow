"use client";

import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import HoldingModal from "@/components/HoldingModal";
import HoldingsList from "@/components/holdings/HoldingsList";
import DashboardHoldingsContent from "@/components/dashboard/DashboardHoldingsContent";
import DashboardPullToRefreshIndicator from "@/components/dashboard/DashboardPullToRefreshIndicator";
import DashboardRefreshNotices from "@/components/dashboard/DashboardRefreshNotices";
import SoldPositions from "@/components/dashboard/SoldPositions";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import { useDeleteHolding } from "@/hooks/useDeleteHolding";
import { useRememberedState } from "@/hooks/useRememberedState";
import type { ComputedHolding, Holding } from "@/lib/constants";
import { downloadPositionsWorkbook } from "@/lib/positions-export";

// The sheet (and Base UI under it) loads once the list is idle, so the first
// tap opens it without a wait but the list itself paints sooner.
const loadHoldingSheet = () => import("@/components/holdings/HoldingSheet");
const HoldingSheet = dynamic(loadHoldingSheet, { ssr: false });

export default function DashboardHoldingsPage() {
  const router = useRouter();
  const deleteHolding = useDeleteHolding();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHolding, setEditingHolding] = useState<Holding | null>(null);
  const [sheetHoldingId, setSheetHoldingId] = useState<string | null>(null);
  const [sheetUsed, setSheetUsed] = useState(false);

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((callback: () => void) => window.setTimeout(callback, 1200));
    idle(() => {
      void loadHoldingSheet();
    });
  }, []);
  const [view, setView] = useRememberedState<"open" | "sold">("holdings-view", "open");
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
    updatePrice,
  } = useDashboardStateContext();

  // Fully sold positions stay in the store (their Activity entries link to them)
  // but are not shown as open positions.
  const openHoldings = computedHoldings.filter((holding) => holding.quantity > 0);
  const soldHoldings = computedHoldings.filter((holding) => holding.quantity <= 0);
  const sheetHolding = openHoldings.find((holding) => holding.id === sheetHoldingId) ?? null;
  const totalValueAed = openHoldings.reduce((sum, holding) => sum + holding.currentValueAed, 0);
  const editHolding = (holding: Holding) => {
    setEditingHolding(holding);
    setModalOpen(true);
  };
  const addHolding = () => {
    setEditingHolding(null);
    setModalOpen(true);
  };
  const viewHolding = (holding: Holding) => router.push(`/dashboard/holdings/${encodeURIComponent(holding.id)}`);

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

        {view === "sold" ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => { setView("open"); }}
              className="-ml-1 inline-flex min-h-11 items-center gap-1 text-[13px] font-medium text-text-secondary hover:text-text-primary"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m12 5-5 5 5 5" />
              </svg>
              Holdings
            </button>
            <SoldPositions
              holdings={soldHoldings}
              transactions={transactions}
              inrToAedRate={inrToAedRate}
              isAmountsVisible={isAmountsVisible}
              onView={viewHolding}
            />
          </div>
        ) : (
        <>
        <div className="sm:hidden">
          <HoldingsList
            holdings={openHoldings}
            isAmountsVisible={isAmountsVisible}
            soldCount={soldHoldings.length}
            onOpen={(holding: ComputedHolding) => {
              setSheetUsed(true);
              setSheetHoldingId(holding.id);
            }}
            onEdit={editHolding}
            onDelete={deleteHolding}
            onAddHolding={addHolding}
            onShowSold={() => setView("sold")}
          />
        </div>
        <div className="hidden sm:block">
        <DashboardHoldingsContent
          holdings={openHoldings}
          isAmountsVisible={isAmountsVisible}
          onView={viewHolding}
          soldCount={soldHoldings.length}
          onShowSold={() => setView("sold")}
          onEdit={editHolding}
          onDelete={deleteHolding}
          onPriceUpdate={updatePrice}
          onAddHolding={addHolding}
          onExport={() => {
            downloadPositionsWorkbook(openHoldings, inrToAedRate).catch((error) => {
              window.alert(error instanceof Error ? error.message : "Failed to export holdings");
            });
          }}
        />
        </div>
        </>
        )}
      </div>

      {sheetUsed ? (
      <HoldingSheet
        holding={sheetHolding}
        onClose={() => setSheetHoldingId(null)}
        onEdit={(holding) => {
          setSheetHoldingId(null);
          editHolding(holding);
        }}
        transactions={transactions}
        totalValueAed={totalValueAed}
        inrToAedRate={inrToAedRate}
        isAmountsVisible={isAmountsVisible}
      />
      ) : null}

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

    </div>
  );
}
