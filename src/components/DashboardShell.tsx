"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { flushSync } from "react-dom";
import { ViewTransition, useEffect, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { requestDashboardRefresh } from "@/lib/dashboard/refresh-controller";
import { clearDeviceData } from "@/lib/pwa/clear-device-data";
import { useTheme } from "@/hooks/useTheme";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import {
  ActivityIcon,
  ChevronLeftIcon,
  EarningsIcon,
  EyeIcon,
  EyeOffIcon,
  HistoryIcon,
  HoldingsIcon,
  MoonIcon,
  OverviewIcon,
  RefreshIcon,
  SectorsIcon,
  SettingsIcon,
  SunIcon,
} from "@/components/shell/icons";
import BrandMark from "@/components/shell/BrandMark";
import TabScreens, { TAB_PATHS, isTabPath, rememberTabScroll, scrollTabToTop, type TabPath } from "@/components/shell/TabScreens";

type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ active?: boolean; className?: string }>;
};

/** The four tabs on phones; the desktop rail adds the secondary pages. */
const TABS: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: OverviewIcon },
  { href: "/dashboard/holdings", label: "Holdings", icon: HoldingsIcon },
  { href: "/dashboard/transactions", label: "Activity", icon: ActivityIcon },
  { href: "/dashboard/earnings", label: "Earnings", icon: EarningsIcon },
];

const SECONDARY: NavItem[] = [
  { href: "/dashboard/history", label: "History", icon: HistoryIcon },
  { href: "/dashboard/sectors", label: "Sectors", icon: SectorsIcon },
];

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Overview",
  "/dashboard/holdings": "Holdings",
  "/dashboard/transactions": "Activity",
  "/dashboard/earnings": "Earnings",
  "/dashboard/history": "History",
  "/dashboard/sectors": "Sectors",
  "/dashboard/settings": "Settings",
};

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(href + "/");
}

// The tab slide that is playing, so a quick second tap can finish it first.
let runningSlide: ReturnType<Document["startViewTransition"]> | null = null;

/** Phones slide between tabs; desktop, Reduce Motion and older browsers swap instantly. */
function slideBetweenTabs(from: TabPath | null, to: TabPath, update: () => void) {
  const canSlide =
    from !== null &&
    typeof document.startViewTransition === "function" &&
    window.matchMedia("(max-width: 1023px)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!canSlide) {
    update();
    return;
  }
  runningSlide?.skipTransition();
  const root = document.documentElement;
  // Tapping a tab to the right moves the pages left, and the other way round.
  root.dataset.tabSlide = TAB_PATHS.indexOf(to) > TAB_PATHS.indexOf(from) ? "forward" : "back";
  const slide = document.startViewTransition(update);
  runningSlide = slide;
  // A slide can be cut short (a second tap, the app going to the background).
  // The tab still switches; only the animation is dropped.
  slide.ready.catch(() => {});
  void slide.finished.finally(() => {
    if (runningSlide !== slide) return;
    runningSlide = null;
    delete root.dataset.tabSlide;
  });
}

type StatusMeta = { lastRefresh: string; fxRate: string; fxUpdatedAt: string };

export default function DashboardShell({ children, user }: { children: ReactNode; user: User }) {
  const router = useRouter();
  const pathname = usePathname();
  const { syncing } = useDashboardStateContext();
  const { displayCurrency, setDisplayCurrency } = useDisplayCurrency();
  const { isDark, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [isAmountsVisible, setIsAmountsVisible] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [statusMeta, setStatusMeta] = useState<StatusMeta | null>(null);
  const [scrolled, setScrolled] = useState(false);
  // The tab just tapped. Switching tabs only changes the URL (no server
  // trip), and Next updates usePathname a moment later, so this shows the tab
  // at once. Ignored once the path changes, so it never needs clearing.
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const activePath = tapped && tapped.from === pathname ? tapped.href : pathname;
  const activeTab = isTabPath(activePath) ? activePath : null;
  const menuRef = useRef<HTMLDivElement | null>(null);

  const title = PAGE_TITLES[activePath] ?? null;
  const isHoldingDetail = activePath.startsWith("/dashboard/holdings/");

  // Any link to a tab (tab bar, rail, "See all", back from a holding) switches
  // in place. Runs before the link's own handler, which then stands down.
  const openTabFromLink = (event: MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const anchor = (event.target as Element).closest?.("a[href]");
    if (!(anchor instanceof HTMLAnchorElement) || anchor.target || anchor.hasAttribute("download")) return;
    // Leaving by any link (another tab, a holding's page): remember where this tab was.
    if (activeTab) rememberTabScroll(activeTab);
    const url = new URL(anchor.href);
    if (url.origin !== window.location.origin || url.search || url.hash) return;
    const href = url.pathname;
    if (!isTabPath(href)) return;
    event.preventDefault();
    setMenuOpen(false);
    if (href === activeTab) {
      // Tapping the current tab again goes back to its top, as on iOS.
      scrollTabToTop();
      return;
    }
    const from = pathname;
    window.history.replaceState(null, "", href);
    // Commit the new tab inside the slide, so it captures the before and after.
    slideBetweenTabs(activeTab, href, () => {
      flushSync(() => { setTapped({ href, from }); });
    });
  };
  const userInitial = user.email?.[0]?.toUpperCase() || "U";

  // Show the glass bar and compact title once the large title has scrolled
  // under the top bar. Re-checked on navigation, which resets the scroll.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 28);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [activePath]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    const handleVisibility = (event: Event) => {
      const detail = (event as CustomEvent<{ visible: boolean }>).detail;
      if (typeof detail?.visible === "boolean") setIsAmountsVisible(detail.visible);
    };
    const handleRefreshState = (event: Event) => {
      const detail = (event as CustomEvent<{ refreshing: boolean }>).detail;
      if (typeof detail?.refreshing === "boolean") setIsRefreshing(detail.refreshing);
    };
    const handleStatusMeta = (event: Event) => {
      const detail = (event as CustomEvent<StatusMeta | null>).detail;
      setStatusMeta(
        detail &&
          typeof detail.lastRefresh === "string" &&
          typeof detail.fxRate === "string" &&
          typeof detail.fxUpdatedAt === "string"
          ? detail
          : null
      );
    };

    window.addEventListener("portflow:visibility-state", handleVisibility);
    window.addEventListener("portflow:refresh-state", handleRefreshState);
    window.addEventListener("portflow:status-meta", handleStatusMeta);
    return () => {
      window.removeEventListener("portflow:visibility-state", handleVisibility);
      window.removeEventListener("portflow:refresh-state", handleRefreshState);
      window.removeEventListener("portflow:status-meta", handleStatusMeta);
    };
  }, []);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await createClient().auth.signOut();
    await clearDeviceData();
    router.push("/login");
    router.refresh();
  };

  const toggleAmounts = () => {
    window.dispatchEvent(
      new CustomEvent("portflow:toggle-visibility", { detail: { visible: !isAmountsVisible } })
    );
  };

  const iconButton =
    "app-press inline-flex h-11 w-11 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-bg-elevated hover:text-text-primary";

  return (
    <div className="app-shell" data-scrolled={scrolled ? "true" : "false"} onClickCapture={openTabFromLink}>
      {/* Desktop icon rail */}
      <nav className="app-rail" aria-label="Dashboard">
        <Link
          href="/dashboard"
          className="app-press mb-4 block"
          aria-label="Portflow home"
        >
          <BrandMark />
        </Link>
        {[...TABS, ...SECONDARY].map((item) => {
          const active = isActive(activePath, item.href);
          const ItemIcon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="app-rail-link"
              aria-current={active ? "page" : undefined}
            >
              <ItemIcon active={active} className="h-[22px] w-[22px]" />
              {item.label}
            </Link>
          );
        })}
        <div className="flex-1" />
        <Link
          href="/dashboard/settings"
          className="app-rail-link"
          aria-current={pathname === "/dashboard/settings" ? "page" : undefined}
        >
          <SettingsIcon active={pathname === "/dashboard/settings"} className="h-[22px] w-[22px]" />
          Settings
        </Link>
      </nav>

      {/* Top bar: compact title on phones once scrolled, page title on desktop */}
      <header className="app-topbar">
        <div className="relative mx-auto flex h-[var(--topbar-height)] max-w-[1440px] items-center gap-2 px-[max(8px,env(safe-area-inset-left))] sm:px-4 lg:h-16 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {isHoldingDetail ? (
              <Link
                href="/dashboard/holdings"
                transitionTypes={["nav-back"]}
                className="app-press -ml-1 inline-flex min-h-11 items-center gap-0.5 pr-2 text-[17px] text-accent"
              >
                <ChevronLeftIcon className="h-6 w-6" />
                Holdings
              </Link>
            ) : null}
            {title ? (
              <h1 className="hidden truncate text-[22px] font-semibold tracking-[-0.02em] text-text-primary lg:block">
                {title}
              </h1>
            ) : null}
            <span
              role="status"
              className={`hidden whitespace-nowrap text-[12px] text-text-muted transition-opacity duration-300 lg:inline ${syncing ? "opacity-100" : "opacity-0"}`}
            >
              {syncing ? "Updating…" : ""}
            </span>
            {statusMeta && !syncing ? (
              <div className="ledger-kicker hidden items-center xl:flex">
                <span>{statusMeta.lastRefresh}</span>
                <span className="mx-3 h-3.5 w-px bg-border-default" aria-hidden="true" />
                <span>
                  AED/INR <span className="font-mono font-medium text-text-secondary">{statusMeta.fxRate}</span>
                </span>
              </div>
            ) : null}
          </div>

          {title ? (
            <div
              className="app-topbar-title pointer-events-none absolute inset-x-0 text-center text-[17px] font-semibold text-text-primary lg:hidden"
              aria-hidden="true"
            >
              {title}
            </div>
          ) : null}

          <div className="relative flex items-center gap-0.5 sm:gap-1">
            {syncing ? (
              <span className="mr-1 whitespace-nowrap text-[12px] text-text-muted lg:hidden" aria-hidden="true">
                Updating…
              </span>
            ) : null}
            {/* Phones: one button that switches currency, to leave room for the title. */}
            <button
              type="button"
              onClick={() => setDisplayCurrency(displayCurrency === "AED" ? "USD" : "AED")}
              className="app-press rounded-full bg-bg-elevated px-2.5 py-1.5 text-[12px] font-semibold text-text-primary sm:hidden"
              aria-label={`Display currency: ${displayCurrency}. Switch to ${displayCurrency === "AED" ? "USD" : "AED"}`}
            >
              {displayCurrency}
            </button>
            <div className="hidden rounded-full bg-bg-elevated p-0.5 sm:inline-flex" role="group" aria-label="Display currency">
              {(["AED", "USD"] as const).map((currency) => (
                <button
                  key={currency}
                  type="button"
                  aria-pressed={displayCurrency === currency}
                  onClick={() => setDisplayCurrency(currency)}
                  className={`rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                    displayCurrency === currency
                      ? "bg-bg-card text-text-primary shadow-sm"
                      : "text-text-muted hover:text-text-primary"
                  }`}
                >
                  {currency}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => requestDashboardRefresh()}
              className={iconButton}
              aria-label={isRefreshing ? "Refreshing prices" : "Refresh prices"}
            >
              <RefreshIcon className={`h-5 w-5 ${isRefreshing ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={toggleAmounts}
              className={`${iconButton} max-lg:hidden`}
              aria-label={isAmountsVisible ? "Hide values" : "Show values"}
              title={isAmountsVisible ? "Hide values" : "Show values"}
            >
              {isAmountsVisible ? <EyeIcon className="h-5 w-5" /> : <EyeOffIcon className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => setTheme(isDark ? "light" : "dark")}
              className={`${iconButton} max-lg:hidden`}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
            </button>

            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="app-press ml-0.5 grid h-9 w-9 place-items-center rounded-full bg-bg-elevated text-[13px] font-semibold text-text-secondary"
                aria-label="Open profile menu"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
              >
                {userInitial}
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-border-default bg-bg-card py-1 shadow-[0_18px_48px_rgba(18,16,14,0.18)]"
                >
                  <div className="border-b border-border-subtle px-4 py-3">
                    <div className="truncate text-sm font-semibold text-text-primary">{user.email}</div>
                  </div>
                  {SECONDARY.map((item) => {
                    const ItemIcon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-text-primary hover:bg-bg-elevated lg:hidden"
                      >
                        <ItemIcon className="h-5 w-5 text-text-muted" />
                        {item.label}
                      </Link>
                    );
                  })}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setTheme(isDark ? "light" : "dark")}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-text-primary hover:bg-bg-elevated lg:hidden"
                  >
                    {isDark ? <SunIcon className="h-5 w-5 text-text-muted" /> : <MoonIcon className="h-5 w-5 text-text-muted" />}
                    {isDark ? "Light appearance" : "Dark appearance"}
                  </button>
                  <Link
                    href="/dashboard/settings"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 px-4 py-3 text-sm font-medium text-text-primary hover:bg-bg-elevated"
                  >
                    <SettingsIcon className="h-5 w-5 text-text-muted" />
                    Settings
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="block w-full border-t border-border-subtle px-4 py-3 text-left text-sm font-medium text-accent-loss hover:bg-bg-elevated"
                  >
                    Sign out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div className="app-main">
        {/* Shrinks back while a sheet is open. Fixed bars stay outside it. */}
        <div className="e-indent mx-auto max-w-[1440px] bg-bg-primary">
          {/* The four tabs stay mounted and switch instantly. */}
          <TabScreens active={activeTab} />
          {/* Every other page comes from the router and fades in with its title. */}
          {activeTab ? null : (
            <ViewTransition key={pathname} enter="page-fade" exit="page-fade" default="none">
              <div>
                {title ? (
                  <h1 className="app-large-title pb-3 pt-0.5 text-[34px] font-bold leading-[41px] tracking-[-0.02em] text-text-primary lg:hidden">
                    {title}
                  </h1>
                ) : null}
                <main>{children}</main>
              </div>
            </ViewTransition>
          )}
        </div>
      </div>

      {/* Docked tab bar on phones and tablets */}
      <nav className="app-tabbar" aria-label="Dashboard tabs">
        {TABS.map((item) => {
          const active = isActive(activePath, item.href);
          const ItemIcon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="app-tab"
              aria-current={active ? "page" : undefined}
            >
              <ItemIcon active={active} className="h-[26px] w-[26px]" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
