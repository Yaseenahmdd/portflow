import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAssistantForRedirect, getAuthChallenge, getBearerToken, getProtectedResourceMetadata } from "../src/lib/mcp/oauth.ts";
import { parseReviewPeriod } from "../src/lib/mcp/periods.ts";
import { buildPeriodReview } from "../src/lib/mcp/portfolio-review.ts";
import { createPortflowMcpServer } from "../src/lib/mcp/server.ts";
import type { PortfolioSnapshot } from "../src/lib/portfolio-snapshots.ts";
import { getSafeNextPath } from "../src/lib/safe-redirect.ts";
import type { PortfolioTransaction } from "../src/lib/transactions.ts";

function snapshot(snapshotDate: string, totalValueAed: number, totalInvestedAed: number): PortfolioSnapshot {
  return {
    snapshotDate,
    totalValueAed,
    totalInvestedAed,
    totalGainLossAed: totalValueAed - totalInvestedAed,
    holdingsCount: 1,
  };
}

function transaction(type: PortfolioTransaction["type"], date: string, extra: Partial<PortfolioTransaction> = {}): PortfolioTransaction {
  return { id: `${type}-${date}`, type, date, platform: "IG", assetName: "Emaar", ticker: "EMAAR", currency: "AED", notes: "", ...extra };
}

function review(snapshots: PortfolioSnapshot[], transactions: PortfolioTransaction[] = [], period = "2026-11", today = "2026-12-17") {
  const parsed = parseReviewPeriod(period);
  assert.ok(parsed);
  return buildPeriodReview({ period: parsed, snapshots, transactions, benchmarkPoints: null, inrToAedRate: 0.04, today });
}

test("review periods cover whole months, quarters and leap years", () => {
  assert.deepEqual(parseReviewPeriod("2028-02"), { label: "2028-02", startDate: "2028-02-01", endDate: "2028-02-29" });
  assert.deepEqual(parseReviewPeriod("2026-q4"), { label: "2026-Q4", startDate: "2026-10-01", endDate: "2026-12-31" });
  assert.equal(parseReviewPeriod("2026")?.endDate, "2026-12-31");
  assert.equal(parseReviewPeriod("2026-11-03..2026-11-20")?.startDate, "2026-11-03");
  for (const bad of ["", "2026-13", "2026-Q5", "2026-11-20..2026-11-03", "2026-02-30..2026-03-01", "last month"]) {
    assert.equal(parseReviewPeriod(bad), null, bad);
  }
});

test("a review opens at the previous close and separates new money from return", () => {
  const result = review([
    snapshot("2026-10-30", 900, 900),
    snapshot("2026-10-31", 1000, 900),
    snapshot("2026-11-15", 1600, 1400),
    snapshot("2026-11-30", 1650, 1400),
    snapshot("2026-12-01", 5000, 1400),
  ]);
  assert.ok(result);
  assert.equal(result.measuredFrom, "2026-10-31");
  assert.equal(result.measuredTo, "2026-11-30");
  assert.equal(result.valueChangeAed, 650);
  assert.equal(result.netInvestedChangeAed, 500);
  assert.equal(result.returnAed, 150);
  assert.equal(result.returnPercent, 10.71);
  assert.equal(result.biggestDrop, null);
  assert.equal(result.sp500, null);
});

test("selling at a profit is not reported as a drop", () => {
  const result = review(
    [snapshot("2026-10-31", 2000, 1000), snapshot("2026-11-10", 1000, 500), snapshot("2026-11-30", 900, 500)],
    [
      transaction("buy", "2026-01-01", { quantity: 100, price: 10 }),
      transaction("sell", "2026-11-10", { quantity: 50, price: 20 }),
      transaction("dividend", "2026-12-05", { amount: 999 }),
    ]
  );
  assert.ok(result);
  assert.equal(result.returnBreakdownAed.realizedGain, 500);
  assert.equal(result.returnBreakdownAed.dividends, 0);
  assert.equal(result.returnAed, -100);
  assert.deepEqual(result.biggestDrop, { percent: -10, peakDate: "2026-10-31", lowDate: "2026-11-30" });
  assert.deepEqual(result.transactions.map((item) => item.type), ["sell"]);
});

test("incomplete history is called out, and too little returns nothing", () => {
  const partial = review([snapshot("2026-09-01", 1, 1), snapshot("2026-11-10", 100, 100), snapshot("2026-11-12", 110, 100)]);
  assert.ok(partial);
  assert.equal(partial.measuredFrom, "2026-11-10");
  assert.ok(partial.notes.some((note) => note.includes("starts on 2026-11-10")));
  assert.ok(partial.notes.some((note) => note.includes("from 2026-11-12")));
  assert.equal(review([snapshot("2026-11-10", 100, 100)]), null);

  const ongoing = review([snapshot("2026-11-30", 100, 100), snapshot("2026-12-17", 110, 100)], [], "2026-12");
  assert.equal(ongoing?.period.complete, false);
});

test("access codes only go to known assistants", () => {
  assert.equal(getAssistantForRedirect("https://chatgpt.com/connector/oauth/abc?code=1"), "ChatGPT");
  assert.equal(getAssistantForRedirect("https://claude.ai/api/mcp/auth_callback"), "Claude");
  for (const bad of [
    "http://chatgpt.com/x",
    "https://chatgpt.com.evil.com/x",
    "https://evil.com/chatgpt.com",
    "https://chatgpt.com@evil.com/x",
    "https://chatgpt.com:8443/x",
    "javascript:alert(1)",
    "not a url",
  ]) {
    assert.equal(getAssistantForRedirect(bad), null, bad);
  }
});

test("sign-in discovery points at this site's connector", () => {
  const metadata = getProtectedResourceMetadata("https://portflow.test", "https://db.test/");
  assert.equal(metadata.resource, "https://portflow.test/api/mcp");
  assert.deepEqual(metadata.authorization_servers, ["https://db.test/auth/v1"]);
  assert.match(getAuthChallenge("https://portflow.test"), /resource_metadata="https:\/\/portflow\.test\/\.well-known\/oauth-protected-resource\/api\/mcp"/);
  assert.equal(getBearerToken("bearer abc.def"), "abc.def");
  assert.equal(getBearerToken("Basic abc"), null);
  assert.equal(getBearerToken(null), null);
});

test("sign-in only returns to pages on this site", () => {
  assert.equal(getSafeNextPath("/oauth/consent?authorization_id=1"), "/oauth/consent?authorization_id=1");
  for (const bad of [null, "", "//evil.com", "/\\evil.com", "/\t/evil.com", "https://evil.com", "dashboard"]) {
    assert.equal(getSafeNextPath(bad), "/dashboard", String(bad));
  }
});

/** Serves rows like PostgREST and records which user each read was limited to. */
function fakeSupabase(tables: Record<string, Array<Record<string, unknown>>>) {
  const userFilters: unknown[] = [];
  const client = {
    from(table: string) {
      let rows = tables[table] ?? [];
      const query = {
        select: () => query,
        order: () => query,
        eq(column: string, value: unknown) {
          if (column === "user_id") userFilters.push(value);
          rows = rows.filter((row) => row[column] === value);
          return query;
        },
        in(column: string, values: unknown[]) {
          rows = rows.filter((row) => values.includes(row[column]));
          return query;
        },
        range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return query;
    },
  };
  return { client: client as unknown as SupabaseClient, userFilters };
}

const holdingRow = (userId: string, id: string, name: string, quantity: number) => ({
  user_id: userId, id, platform: "IG", asset_name: name, ticker: "", asset_class: "Stocks", allocation_class: "Stocks",
  sector: "Real estate", geography: "Others", risk: "Medium", quantity, avg_buy_price: 10, current_price: 12, currency: "AED",
  notes: "private note", price_source: "manual", scheme_code: null, last_price_update: null, price_as_of: null,
  price_session: null, previous_close: null, day_change_percent: null, purchases: null,
});

async function connect(supabase: SupabaseClient) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1.0.0" });
  await Promise.all([createPortflowMcpServer(supabase, "me").connect(serverSide), client.connect(clientSide)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as Array<{ text: string }>)[0].text;
    return { isError: Boolean(result.isError), text };
  };
  return { client, call };
}

test("the connector offers only read-only tools and only the user's own rows", async () => {
  const transactionRow = (index: number) => ({
    user_id: "me", id: `t${String(index).padStart(5, "0")}`, transaction_type: "dividend", transaction_date: "2026-11-01",
    holding_id: null, platform: "IG", asset_name: "Emaar", ticker: "EMAAR", currency: "AED", quantity: null, unit_price: null,
    amount: 1, fees: 0, fx_rate_to_aed: null, target_currency: null, target_amount: null, split_ratio: null, notes: "private note",
  });
  const { client: supabase, userFilters } = fakeSupabase({
    holdings: [holdingRow("me", "1", "Mine", 5), holdingRow("me", "2", "Sold", 0), holdingRow("other", "3", "Theirs", 5)],
    transactions: Array.from({ length: 1205 }, (_, index) => transactionRow(index)),
  });
  const { client, call } = await connect(supabase);

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ["get_earnings", "get_period_review", "get_portfolio", "list_transactions"]);
  assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true));

  const portfolio = await call("get_portfolio");
  const data = JSON.parse(portfolio.text);
  assert.deepEqual(data.holdings.map((holding: { name: string }) => holding.name), ["Mine"]);
  assert.equal(data.totals.holdingsValueAed, 60);
  assert.equal(data.totals.cashAed, 1205);
  assert.ok(!portfolio.text.includes("private note"));

  const listed = JSON.parse((await call("list_transactions", { asset: "emaar" })).text);
  assert.equal(listed.matching, 1205);
  assert.equal(listed.returned, 200);

  const noHistory = await call("get_period_review", { period: "2026-11" });
  assert.equal(noHistory.isError, true);
  assert.match(noHistory.text, /no saved portfolio history/);
  assert.equal((await call("list_transactions", { start_date: "2026-02-30" })).isError, true);

  assert.ok(userFilters.length > 0 && userFilters.every((id) => id === "me"));
  await client.close();
});

test("the endpoint turns away bad tokens and serves the token's owner", async (t) => {
  const env = { ...process.env };
  const realFetch = globalThis.fetch;
  t.after(() => {
    process.env = env;
    globalThis.fetch = realFetch;
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

  const reads: Array<{ method: string; path: string; user: string | null; authorization: string | null }> = [];
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const authorization = request.headers.get("authorization");
    if (url.pathname === "/auth/v1/user") {
      return authorization === "Bearer good.user.token"
        ? Response.json({ id: "me", aud: "authenticated", email: "me@portflow.test" })
        : Response.json({ code: 403, msg: "invalid JWT" }, { status: 403 });
    }
    reads.push({ method: request.method, path: url.pathname, user: url.searchParams.get("user_id"), authorization });
    return Response.json(url.pathname === "/rest/v1/holdings" ? [holdingRow("me", "1", "Mine", 5)] : []);
  };

  const { GET, POST } = await import("../src/app/api/mcp/route.ts");
  const send = (token: string | null, body: unknown) =>
    POST(
      new Request("https://portflow.test/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      })
    );
  const callPortfolio = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_portfolio", arguments: {} } };

  for (const token of [null, "bad.user.token"]) {
    const refused = await send(token, callPortfolio);
    assert.equal(refused.status, 401);
    assert.match(refused.headers.get("www-authenticate") ?? "", /resource_metadata="https:\/\/portflow\.test/);
  }
  assert.equal(reads.length, 0);

  const started = await send("good.user.token", {
    jsonrpc: "2.0",
    id: 0,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  });
  assert.equal(started.status, 200);
  assert.equal((await started.json()).result.serverInfo.name, "portflow");

  const response = await send("good.user.token", callPortfolio);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { result } = await response.json();
  assert.equal(JSON.parse(result.content[0].text).holdings[0].name, "Mine");
  assert.ok(reads.length >= 3);
  assert.ok(reads.every((read) => read.method === "GET" && read.authorization === "Bearer good.user.token"));
  assert.ok(reads.filter((read) => read.path !== "/rest/v1/market_rates").every((read) => read.user === "eq.me"));

  const listen = await GET(
    new Request("https://portflow.test/api/mcp", { headers: { Authorization: "Bearer good.user.token" } })
  );
  assert.equal(listen.status, 405);
});
