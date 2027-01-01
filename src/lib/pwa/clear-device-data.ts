import { THEME_STORAGE_KEY } from "@/lib/theme";

// Display preferences that say nothing about the portfolio stay on sign-out.
const KEPT_KEYS = new Set([THEME_STORAGE_KEY, "portflow-display-currency"]);

/**
 * Remove this device's copy of the portfolio on sign-out: saved holdings,
 * transactions and snapshots in localStorage, and the cached pages.
 */
export async function clearDeviceData() {
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith("portflow") && !KEPT_KEYS.has(key))
      .forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Storage can be unavailable in private mode; nothing was saved then.
  }

  if ("caches" in window) {
    try {
      // The precache holds only the app's own build files and offline page;
      // every other cache (pages, runtime copies) may hold account data.
      const names = await window.caches.keys();
      await Promise.all(
        names.filter((name) => !name.startsWith("serwist-precache")).map((name) => window.caches.delete(name))
      );
    } catch {
      // Ignore: caches are also replaced on the next service worker update.
    }
  }
}
