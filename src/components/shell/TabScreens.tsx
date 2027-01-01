"use client";

import dynamic from "next/dynamic";
import { Activity, useEffect, useLayoutEffect, useRef } from "react";

/**
 * The four tabs stay mounted, like a native tab bar: switching shows one and
 * hides the others (React keeps their state and DOM), so nothing reloads or
 * re-renders from scratch, and each tab keeps its scroll position.
 */

export const TAB_PATHS = ["/dashboard", "/dashboard/holdings", "/dashboard/transactions", "/dashboard/earnings"] as const;
export type TabPath = (typeof TAB_PATHS)[number];

export function isTabPath(path: string): path is TabPath {
  return (TAB_PATHS as readonly string[]).includes(path);
}

const TAB_TITLES: Record<TabPath, string> = {
  "/dashboard": "Overview",
  "/dashboard/holdings": "Holdings",
  "/dashboard/transactions": "Activity",
  "/dashboard/earnings": "Earnings",
};

const Skeleton = () => <div className="skeleton h-[28rem] rounded-[24px]" />;

const SCREENS = {
  "/dashboard": dynamic(() => import("@/app/dashboard/page"), { loading: Skeleton }),
  "/dashboard/holdings": dynamic(() => import("@/app/dashboard/holdings/page"), { loading: Skeleton }),
  "/dashboard/transactions": dynamic(() => import("@/app/dashboard/transactions/page"), { loading: Skeleton }),
  "/dashboard/earnings": dynamic(() => import("@/app/dashboard/earnings/page"), { loading: Skeleton }),
} satisfies Record<TabPath, unknown>;

// Last scroll position of each tab, kept for the whole session.
const scrollPositions = new Map<string, number>();

/** Call before leaving a tab, so coming back lands where you were. */
export function rememberTabScroll(path: TabPath) {
  scrollPositions.set(path, window.scrollY);
}

export function scrollTabToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export default function TabScreens({ active }: { active: TabPath | null }) {
  const activeRef = useRef<TabPath | null>(active);

  // Put the shown tab back where it was, before the browser paints.
  useLayoutEffect(() => {
    activeRef.current = active;
    if (active) window.scrollTo(0, scrollPositions.get(active) ?? 0);
  }, [active]);

  useEffect(() => {
    const onScroll = () => {
      if (activeRef.current) scrollPositions.set(activeRef.current, window.scrollY);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      {TAB_PATHS.map((path) => {
        const Screen = SCREENS[path];
        return (
          // Hidden tabs render in idle time, so even the first switch is ready.
          <Activity key={path} mode={path === active ? "visible" : "hidden"}>
            <div>
              <h1 className="app-large-title pb-3 pt-0.5 text-[34px] font-bold leading-[41px] tracking-[-0.02em] text-text-primary lg:hidden">
                {TAB_TITLES[path]}
              </h1>
              <main>
                <Screen />
              </main>
            </div>
          </Activity>
        );
      })}
    </>
  );
}
