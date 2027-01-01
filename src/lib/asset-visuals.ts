import type { AssetClass, Holding } from "@/lib/constants";
import { CRYPTO_IDS } from "@/lib/constants";

/** Direction E: one colour per asset class (see .interface-design/system.md). */
export const CLASS_COLORS: Record<AssetClass, string> = {
  ETFs: "#8b9cff",
  Stocks: "#ff8a65",
  Crypto: "#ffc857",
  "Mutual Funds": "#5fd3b5",
  Cash: "#b9ae9f",
  Gold: "#e2b85c",
  Bonds: "#9cc3e6",
  Others: "#a89f94",
};

export const CLASS_LABELS: Record<AssetClass, string> = {
  ETFs: "ETFs",
  Stocks: "Stocks",
  Crypto: "Crypto",
  "Mutual Funds": "Funds",
  Cash: "Cash",
  Gold: "Gold",
  Bonds: "Bonds",
  Others: "Other",
};

export function holdingClass(holding: Pick<Holding, "assetClass" | "allocationClass">): AssetClass {
  return holding.allocationClass ?? holding.assetClass;
}

export function classColor(assetClass: AssetClass) {
  return CLASS_COLORS[assetClass] ?? CLASS_COLORS.Others;
}

/** Two letters for the logo fallback: "NVIDIA" → "NV", "Emaar Properties" → "EP". */
export function holdingInitials(holding: Pick<Holding, "assetName" | "ticker">) {
  const words = (holding.assetName || holding.ticker || "?")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2 && !/^(the|of|and)$/i.test(words[1])) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return (words[0] ?? "?").slice(0, 2).toUpperCase();
}

/**
 * Where to look up a logo, or null when there is no reliable source.
 * Only US listings and known coins are looked up: other markets reuse short
 * symbols that would match the wrong company's logo.
 */
export function logoLookup(holding: Pick<Holding, "ticker" | "assetClass" | "geography">) {
  const symbol = holding.ticker.trim().toUpperCase().replace(/\.(US|O|N)$/, "");
  if (holding.assetClass === "Crypto") {
    const base = symbol.replace(/[-/]?(USD|USDT|AED)$/, "");
    return CRYPTO_IDS[base] ? { kind: "crypto" as const, symbol: base } : null;
  }
  if ((holding.assetClass === "Stocks" || holding.assetClass === "ETFs") && holding.geography === "US") {
    return /^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol) ? { kind: "stock" as const, symbol } : null;
  }
  return null;
}

export const REGION_COLORS: Record<string, string> = {
  India: "#ff9f5a",
  US: "#8b9cff",
  UAE: "#5fd3b5",
  Global: "#c9b8ff",
};

/** For lists whose keys aren't known ahead, such as platforms. */
export const SERIES_COLORS = ["#8b9cff", "#ff8a65", "#5fd3b5", "#ffc857", "#c9b8ff", "#b9ae9f", "#9cc3e6", "#e2b85c"];

export function seriesColor(index: number) {
  return SERIES_COLORS[index % SERIES_COLORS.length];
}
