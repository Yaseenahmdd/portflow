import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_INR_TO_AED_RATE } from "@/lib/dashboard/persistence";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { mapRowToHolding, type HoldingRow } from "@/lib/holdings-store";
import { fetchRemoteInrToAedRate } from "@/lib/market-rates";
import { mapRowToSnapshot, type PortfolioSnapshotRow } from "@/lib/portfolio-snapshots";
import { mapRowToTransaction, type TransactionRow } from "@/lib/transactions-store";

// Supabase returns at most 1,000 rows per request by default.
const PAGE_SIZE = 1000;

type UserTable = "holdings" | "portfolio_snapshots" | "transactions";

async function readAllRows<Row>(client: SupabaseClient, table: UserTable, userId: string, orderBy: string[]) {
  const rows: Row[] = [];
  for (;;) {
    let query = client.from(table).select("*").eq("user_id", userId);
    for (const column of orderBy) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

export async function readHoldings(client: SupabaseClient, userId: string) {
  const rows = await readAllRows<HoldingRow>(client, "holdings", userId, ["id"]);
  return normalizeHoldings(rows.map(mapRowToHolding)).normalized;
}

export async function readSnapshots(client: SupabaseClient, userId: string) {
  const rows = await readAllRows<PortfolioSnapshotRow>(client, "portfolio_snapshots", userId, ["snapshot_date"]);
  return rows.map(mapRowToSnapshot);
}

/** Oldest first. */
export async function readTransactions(client: SupabaseClient, userId: string) {
  const rows = await readAllRows<TransactionRow>(client, "transactions", userId, ["transaction_date", "id"]);
  return rows.map(mapRowToTransaction);
}

export async function readInrToAedRate(client: SupabaseClient) {
  return (await fetchRemoteInrToAedRate(client))?.rate ?? DEFAULT_INR_TO_AED_RATE;
}
