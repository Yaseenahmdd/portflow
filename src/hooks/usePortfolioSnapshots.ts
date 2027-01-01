"use client";

import { useEffect, useMemo, useState } from "react";
import {
  fetchPortfolioSnapshots,
  persistLocalPortfolioSnapshots,
  syncPortfolioSnapshot,
  type PortfolioSnapshot,
  upsertSnapshotInList,
} from "@/lib/portfolio-snapshots";
import { isRefreshTokenReuseError } from "@/lib/supabase/errors";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";

interface SummarySnapshotInput {
  totalValue: number;
  totalInvested: number;
  totalGainLoss: number;
}

interface UsePortfolioSnapshotsOptions {
  /** Holdings are loaded: saved history can be read and shown. */
  mounted: boolean;
  /** Holdings agree with Activity, so today's value is safe to save. */
  canRecord: boolean;
  userId: string;
  holdingsCount: number;
  summary: SummarySnapshotInput;
}

// Keyed in Dubai time so it matches the lookups in portfolio-analytics.
function getTodaySnapshotDate() {
  return getDubaiDateKey(new Date());
}

export function usePortfolioSnapshots({
  mounted,
  canRecord,
  userId,
  holdingsCount,
  summary,
}: UsePortfolioSnapshotsOptions) {
  const [storedSnapshots, setStoredSnapshots] = useState<PortfolioSnapshot[]>([]);

  const snapshot = useMemo<PortfolioSnapshot>(() => ({
    snapshotDate: getTodaySnapshotDate(),
    totalValueAed: summary.totalValue,
    totalInvestedAed: summary.totalInvested,
    totalGainLossAed: summary.totalGainLoss,
    holdingsCount,
  }), [holdingsCount, summary.totalGainLoss, summary.totalInvested, summary.totalValue]);

  const snapshots = useMemo(
    () => upsertSnapshotInList(storedSnapshots, snapshot),
    [snapshot, storedSnapshots]
  );

  useEffect(() => {
    if (!mounted) {
      return;
    }

    let active = true;

    void (async () => {
      const history = await fetchPortfolioSnapshots(userId);
      if (active) {
        setStoredSnapshots(history);
      }
    })();

    return () => {
      active = false;
    };
  }, [mounted, userId]);

  useEffect(() => {
    if (!mounted) {
      return;
    }

    const handleSnapshotsRebuilt = (event: Event) => {
      const detail = (event as CustomEvent<{ snapshots?: PortfolioSnapshot[] }>).detail;
      if (Array.isArray(detail?.snapshots)) {
        setStoredSnapshots(detail.snapshots);
      }
    };

    window.addEventListener("portflow:snapshots-rebuilt", handleSnapshotsRebuilt);
    return () => window.removeEventListener("portflow:snapshots-rebuilt", handleSnapshotsRebuilt);
  }, [mounted]);

  // Reading history above must not wait on this: while Activity has entries
  // to review, holdings may never settle, and the charts would stay empty.
  useEffect(() => {
    if (!canRecord) {
      return;
    }
    persistLocalPortfolioSnapshots(userId, snapshots);

    void (async () => {
      try {
        await syncPortfolioSnapshot(userId, snapshot);
      } catch (error) {
        if (!isRefreshTokenReuseError(error)) {
          console.error("Failed to sync portfolio snapshot:", error);
        }
      }
    })();
  }, [canRecord, snapshot, snapshots, userId]);

  return { snapshots };
}
