export const THEME_STORAGE_KEY = "portflow-theme";

/** Page colours, used for the browser bar, the manifest and splash screens. */
export const THEME_COLORS = {
  light: "#f4f1ec",
  dark: "#12100e",
} as const;

export type ThemeChoice = "light" | "dark";

export function readStoredTheme(): ThemeChoice | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "dark" || stored === "light" ? stored : null;
  } catch {
    return null;
  }
}

export function systemPrefersDark() {
  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
}

/** Apply a theme to the page: class, color-scheme and browser bar colour. */
export function applyTheme(theme: ThemeChoice) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", THEME_COLORS[theme]);
  });
}

/**
 * Runs in <head> before the first paint so dark mode never flashes light.
 * Uses the saved choice, otherwise the phone's setting. It also puts a
 * theme-color first in <head> for the theme actually shown: iOS colours the
 * status bar from it at launch, and the light/dark pair Next writes follows
 * the phone's setting, not the app's (a dark phone showed a black bar over a
 * light app).
 */
export const themeBootScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY
)});var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";var m=document.createElement("meta");m.name="theme-color";m.content=d?${JSON.stringify(
  THEME_COLORS.dark
)}:${JSON.stringify(THEME_COLORS.light)};document.head.insertBefore(m,document.head.firstChild);}catch(e){}})();`;
