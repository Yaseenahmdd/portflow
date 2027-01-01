"use client";

import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { useDashboardState } from "@/hooks/useDashboardState";
import type { FundingHistory } from "@/lib/monthly-investments";
import { PERFORMANCE_KEY, readPerformanceStart } from "@/lib/performance-history";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import { createClient } from "@/lib/supabase/client";

type DashboardStateValue = ReturnType<typeof useDashboardState> & {
  fundingHistory: Promise<FundingHistory | undefined>;
  performanceStart: string | null;
  savePerformanceStart: (date: string | null) => Promise<void>;
};

const demoKey = PERFORMANCE_KEY + "-demo-user";
function subscribeToDemoChanges(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(demoKey, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(demoKey, onChange);
  };
}

const DashboardStateContext = createContext<DashboardStateValue | null>(null);

export function DashboardStateProvider({
  children,
  initialUserId,
  initialPerformanceStart = null,
  fundingHistory,
}: {
  children: ReactNode;
  initialUserId: string;
  initialPerformanceStart?: string | null;
  /** Streamed from the server; read it with use() inside a Suspense boundary. */
  fundingHistory: Promise<FundingHistory | undefined>;
}) {
  const dashboardState = useDashboardState(initialUserId);
  const [accountStart, setAccountStart] = useState(initialPerformanceStart);
  const demo = initialUserId === "demo-user";
  const performanceStart = useSyncExternalStore(
    subscribeToDemoChanges,
    () => demo ? readPerformanceStart(localStorage.getItem(demoKey), getDubaiDateKey(new Date())) : accountStart,
    () => initialPerformanceStart
  );

  async function savePerformanceStart(date: string | null) {
    if (date !== null && !readPerformanceStart(date, getDubaiDateKey(new Date()))) {
      throw new Error("Choose a valid date up to today.");
    }
    if (demo) {
      if (date) localStorage.setItem(demoKey, date);
      else localStorage.removeItem(demoKey);
      window.dispatchEvent(new Event(demoKey));
      return;
    }
    const client = createClient();
    const { data: { user } } = await client.auth.getUser();
    if (user?.id !== initialUserId) throw new Error("Reload this page to check your account.");
    const { error } = await client.auth.updateUser({ data: { [PERFORMANCE_KEY]: date ?? "full" } });
    if (error) throw new Error("Could not save your performance start date. Please try again.");
    setAccountStart(date);
  }

  return (
    <DashboardStateContext.Provider value={{ ...dashboardState, fundingHistory, performanceStart, savePerformanceStart }}>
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
