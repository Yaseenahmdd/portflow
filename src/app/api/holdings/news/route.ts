import { fetchHeadlines } from "@/lib/api/yahoo-news";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const MAX_HEADLINES = 5;

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const symbol = (new URL(request.url).searchParams.get("symbol") ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(symbol)) {
    return Response.json({ success: false, error: "Invalid symbol" }, { status: 400 });
  }

  const headlines = await fetchHeadlines(symbol, { fresh: true });
  return Response.json({ success: true, data: { headlines: headlines.slice(0, MAX_HEADLINES) } });
}
