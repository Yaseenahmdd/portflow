import { NextResponse, type NextRequest } from "next/server";
import { CRYPTO_IDS } from "@/lib/constants";

// Logos are fetched here, not by the phone, so the logo services never learn
// which device or account holds which asset.

const SYMBOL_PATTERN = /^[A-Z][A-Z0-9.-]{0,9}$/;
const MAX_BYTES = 256 * 1024;
const TIMEOUT_MS = 5_000;
const WEEK = 7 * 24 * 60 * 60;
// A miss may be a rate limit or a timeout, so it is retried sooner.
const MISS_SECONDS = 60 * 60;

type Logo = { body: ArrayBuffer; type: string } | null;
const memory = new Map<string, { logo: Logo; at: number }>();
// The route is public, so bound the cache: made-up symbols can't grow it forever.
const MAX_REMEMBERED = 500;

function remember(key: string, logo: Logo) {
  memory.delete(key);
  memory.set(key, { logo, at: Date.now() });
  if (memory.size > MAX_REMEMBERED) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
}

async function fetchImage(url: string): Promise<Logo> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: "follow" });
  if (!response.ok) return null;
  const type = response.headers.get("content-type") ?? "";
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif)/.test(type)) return null;
  const body = await response.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_BYTES) return null;
  return { body, type: type.split(";")[0] };
}

async function findCoinImage(id: string): Promise<string | null> {
  const response = await fetch(
    `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) }
  );
  if (!response.ok) return null;
  const data = (await response.json()) as { image?: { small?: string; large?: string } };
  const url = data.image?.large ?? data.image?.small;
  return url && url.startsWith("https://") ? url : null;
}

async function loadLogo(kind: string, symbol: string): Promise<Logo> {
  if (kind === "crypto") {
    const id = CRYPTO_IDS[symbol];
    if (!id) return null;
    const url = await findCoinImage(id);
    return url ? fetchImage(url) : null;
  }
  return fetchImage(`https://assets.parqet.com/logos/symbol/${encodeURIComponent(symbol)}?format=png`);
}

export async function GET(request: NextRequest) {
  const kind = request.nextUrl.searchParams.get("kind") ?? "stock";
  const symbol = (request.nextUrl.searchParams.get("symbol") ?? "").toUpperCase();
  if ((kind !== "stock" && kind !== "crypto") || !SYMBOL_PATTERN.test(symbol)) {
    return new NextResponse(null, { status: 400 });
  }

  const key = `${kind}:${symbol}`;
  const cached = memory.get(key);
  let logo: Logo;
  const maxAge = (cached?.logo ? WEEK : MISS_SECONDS) * 1000;
  if (cached && Date.now() - cached.at < maxAge) {
    logo = cached.logo;
  } else {
    logo = await loadLogo(kind, symbol).catch(() => null);
    remember(key, logo);
  }

  if (!logo) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": `public, max-age=${MISS_SECONDS}` },
    });
  }

  return new NextResponse(logo.body, {
    headers: {
      "Content-Type": logo.type,
      "Cache-Control": `public, max-age=${WEEK}, stale-while-revalidate=${WEEK * 4}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
