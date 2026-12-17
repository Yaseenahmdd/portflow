"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useDashboardState } from "@/hooks/useDashboardState";
import type { FundingHistory } from "@/lib/monthly-investments";

type DashboardStateValue = ReturnType<typeof useDashboardState> & { fundingHistory?: FundingHistory };

const DashboardStateContext = createContext<DashboardStateValue | null>(null);

export function DashboardStateProvider({
  children,
  initialUserId,
  fundingHistory,
}: {
  children: ReactNode;
  initialUserId: string;
  fundingHistory?: FundingHistory;
}) {
  const dashboardState = useDashboardState(initialUserId);

  return (
    <DashboardStateContext.Provider value={{ ...dashboardState, fundingHistory }}>
      {children}
    </DashboardStateContext.Provider>
  );
}

export function useDashboardStateContext() {
  const context = useContext(DashboardStateContext);

  if (!context) {
    throw new Error("useDashboardStateContext must be used within a DashboardStateProvider.");
  }

  return context;
}
