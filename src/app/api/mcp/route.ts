import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createClient } from "@supabase/supabase-js";
import { getAuthChallenge, getBearerToken } from "@/lib/mcp/oauth";
import { createPortflowMcpServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key && url !== "your_supabase_project_url" ? { url, key } : null;
}

/** A client that acts as the token's owner, or `null` when the token isn't valid. */
async function authenticate(request: Request, config: { url: string; key: string }) {
  const token = getBearerToken(request.headers.get("authorization"));
  if (!token) return null;

  const client = createClient(config.url, config.key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  // Asks Supabase rather than only checking the signature, so ended sessions are refused.
  const { data, error } = await client.auth.getUser(token);
  return error || !data.user ? null : { client, userId: data.user.id };
}

async function handle(request: Request) {
  const config = getSupabaseConfig();
  if (!config) {
    return Response.json({ error: "The connector needs Supabase to be configured." }, { status: 503 });
  }

  const session = await authenticate(request, config);
  if (!session) {
    return Response.json(
      { error: "Sign in to Portflow to use this connector." },
      {
        status: 401,
        headers: {
          "WWW-Authenticate": getAuthChallenge(new URL(request.url).origin),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  // Stateless: every request gets its own server, which suits serverless hosting.
  const server = createPortflowMcpServer(session.client, session.userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export { handle as DELETE, handle as GET, handle as POST };
