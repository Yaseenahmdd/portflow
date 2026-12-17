export const MCP_PATH = "/api/mcp";
const PROTECTED_RESOURCE_PATH = "/.well-known/oauth-protected-resource";

// Supabase lets any app register itself as an OAuth client, so the consent page
// only ever hands an authorization code to an assistant we recognise.
const ALLOWED_REDIRECT_HOSTS = new Map([
  ["chatgpt.com", "ChatGPT"],
  ["chat.openai.com", "ChatGPT"],
  ["claude.ai", "Claude"],
  ["claude.com", "Claude"],
]);

/** The assistant a redirect goes to, or `null` when it isn't one we trust. */
export function getAssistantForRedirect(redirectUrl: string) {
  try {
    const url = new URL(redirectUrl);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    return ALLOWED_REDIRECT_HOSTS.get(url.hostname) ?? null;
  } catch {
    return null;
  }
}

export function getProtectedResourceMetadata(origin: string, supabaseUrl: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [`${supabaseUrl.replace(/\/+$/, "")}/auth/v1`],
    bearer_methods_supported: ["header"],
    scopes_supported: ["email"],
    resource_name: "Portflow",
  };
}

export function getAuthChallenge(origin: string) {
  return `Bearer resource_metadata="${origin}${PROTECTED_RESOURCE_PATH}${MCP_PATH}", scope="email"`;
}

export function getBearerToken(header: string | null) {
  return header?.match(/^Bearer +([^\s]+)$/i)?.[1] ?? null;
}
