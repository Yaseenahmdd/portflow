import type { Holding } from "@/lib/constants";
import { DEFAULT_INR_TO_AED_RATE } from "@/lib/dashboard/persistence";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { replacePortfolioSnapshots, type PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import type { PortfolioTransaction } from "@/lib/transactions";

interface HistoryApiResponse {
  success: boolean;
  error?: string;
  data?: {
    snapshots: PortfolioSnapshot[];
    unavailableAssets: string[];
    usedFallbackFx: boolean;
    assumedStart?: boolean;
    dividendsIncluded: false;
  };
}

/**
 * Rebuilds daily portfolio values from historical closing prices, NAVs and
 * INR/AED rates, saves them, and tells the charts. Returns a one-line summary.
 */
export async function rebuildMarketHistory({
  userId,
  holdings,
  transactions,
  inrToAedRate,
}: {
  userId: string;
  holdings: Holding[];
  transactions: PortfolioTransaction[];
  inrToAedRate: number;
}): Promise<string> {
  const { normalized } = normalizeHoldings(holdings);
  const fallbackInrToAedRate =
    Number.isFinite(inrToAedRate) && inrToAedRate > 0 ? inrToAedRate : DEFAULT_INR_TO_AED_RATE;

  const response = await fetch("/api/prices/history", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ holdings: normalized, transactions, fallbackInrToAedRate }),
  });
  if (response.status === 401) throw new Error("Sign in to build history from market prices");
  const payload = (await response.json()) as HistoryApiResponse;

  if (!response.ok || !payload.success || !payload.data?.snapshots.length) {
    throw new Error(payload.error || "No historical prices were returned");
  }

  const rebuiltSnapshots = payload.data.snapshots;
  await replacePortfolioSnapshots(userId, rebuiltSnapshots);
  window.dispatchEvent(new CustomEvent("portflow:snapshots-rebuilt", { detail: { snapshots: rebuiltSnapshots } }));

  const notes = [
    payload.data.assumedStart
      ? "Holdings without purchase dates are counted at today's quantity for the past year."
      : "",
    payload.data.unavailableAssets.length
      ? `Transaction-price fallback used for ${payload.data.unavailableAssets.join(", ")}.`
      : "",
    payload.data.usedFallbackFx ? "Current INR/AED rate used where historical FX was unavailable." : "",
  ].filter(Boolean);

  return `Rebuilt ${rebuiltSnapshots.length} daily portfolio values. Dividends excluded.${notes.length ? ` ${notes.join(" ")}` : ""}`;
}
