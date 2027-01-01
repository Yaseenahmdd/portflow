"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY, applyTheme, readStoredTheme, systemPrefersDark, type ThemeChoice } from "@/lib/theme";

const THEME_EVENT = "portflow:theme-change";

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener(THEME_EVENT, onChange);
  return () => {
    observer.disconnect();
    window.removeEventListener(THEME_EVENT, onChange);
  };
}

const getSnapshot = () => document.documentElement.classList.contains("dark");
const getServerSnapshot = () => false;

/** Whether dark mode is on. The class is set before paint by the boot script. */
export function useIsDarkTheme() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Dark mode state plus a setter that saves the choice. With no saved choice
 * the page follows the phone's setting, including changes while it's open.
 */
export function useTheme() {
  const isDark = useIsDarkTheme();

  useEffect(() => {
    // Sync the browser bar colour with what the boot script chose. Read the
    // class, not `isDark`: during hydration that is still the server value.
    applyTheme(getSnapshot() ? "dark" : "light");
  }, []);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const follow = () => {
      if (!readStoredTheme()) applyTheme(systemPrefersDark() ? "dark" : "light");
    };
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, []);

  const setTheme = useCallback((theme: ThemeChoice) => {
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Private mode: the choice lasts for this visit only.
    }
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { dark: theme === "dark" } }));
  }, []);

  return { isDark, setTheme };
}
