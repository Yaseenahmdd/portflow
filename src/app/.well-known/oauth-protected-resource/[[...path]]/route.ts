import { getProtectedResourceMetadata } from "@/lib/mcp/oauth";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export const dynamic = "force-dynamic";

/** Tells an assistant which server signs users in for the Portflow connector. */
export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return Response.json({ error: "The connector needs Supabase to be configured." }, { status: 503 });
  }
  return Response.json(
    getProtectedResourceMetadata(new URL(request.url).origin, process.env.NEXT_PUBLIC_SUPABASE_URL!),
    { headers: { "Access-Control-Allow-Origin": "*" } }
  );
}
