import { fetchHistoricalPriceHistories, fetchYahooCloseHistory } from "@/lib/api/historical-prices";
import { USD_TO_AED } from "@/lib/constants";
import { isHolding } from "@/lib/holding-validation";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { addDays, isDateKey } from "@/lib/mcp/periods";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily prices for one holding, in the holding's own currency. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { holding?: unknown; start?: unknown };
    if (!isHolding(body.holding) || typeof body.start !== "string" || !isDateKey(body.start)) {
      return Response.json({ success: false, error: "Invalid holding data" }, { status: 400 });
    }

    const [holding] = normalizeHoldings([body.holding]).normalized;
    const endDate = getDubaiDateKey(new Date());
    const earliest = addDays(endDate, -3660);
    const startDate = body.start > earliest ? body.start : earliest;

    if (holding.priceSource === "coingecko" && holding.currency !== "INR") {
      // CoinGecko's free history stops at one year.
      const rate = holding.currency === "AED" ? USD_TO_AED : 1;
      const points = await fetchYahooCloseHistory(`${holding.ticker.trim().toUpperCase()}-USD`, startDate, endDate);
      return Response.json({
        success: true,
        data: { points: points.map(({ date, price }) => ({ date, price: price * rate })) },
      });
    }

    // Purchases would otherwise cut the history off at the first one.
    const { histories } = await fetchHistoricalPriceHistories(
      [{ ...holding, purchases: [] }],
      startDate,
      endDate
    );

    return Response.json({ success: true, data: { points: histories[holding.id] ?? [] } });
  } catch (error) {
    console.error("[holdings/history] Failed to load price history", error);
    return Response.json({ success: false, error: "Failed to load price history" }, { status: 500 });
  }
}
