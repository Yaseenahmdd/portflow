import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_INR_TO_AED_RATE } from "@/lib/dashboard/persistence";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { mapHoldingToRow, mapRowToHolding, type HoldingRow } from "@/lib/holdings-store";
import { fetchRemoteInrToAedRate } from "@/lib/market-rates";
import type { PlannedEntry } from "@/lib/mcp/transaction-entry";
import { mapRowToSnapshot, type PortfolioSnapshotRow } from "@/lib/portfolio-snapshots";
import { mapRowToTransaction, mapTransactionToRow, type TransactionRow } from "@/lib/transactions-store";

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

/** Saves an entry with whatever it depends on, and leaves nothing behind if the entry can't be saved. */
export async function savePlannedEntry(client: SupabaseClient, userId: string, plan: PlannedEntry) {
  const { entry, newHolding, openingPurchases } = plan;
  if (newHolding) {
    const { error } = await client.from("holdings").insert(mapHoldingToRow(userId, newHolding));
    if (error) throw new Error(`holdings: ${error.message}`);
  }
  const { error } = await client
    .from("transactions")
    .insert([...openingPurchases, entry].map((item) => mapTransactionToRow(userId, item)));
  if (error) {
    if (newHolding) await deleteEmptyAddedHolding(client, userId, newHolding.id);
    throw new Error(`transactions: ${error.message}`);
  }
}

/** Best effort: an empty holding left behind changes no figures. */
export async function deleteEmptyAddedHolding(client: SupabaseClient, userId: string, id: string) {
  const { error } = await client
    .from("holdings")
    .delete()
    .eq("user_id", userId)
    .eq("id", id)
    .eq("quantity", 0)
    .not("added_by", "is", null);
  if (error) console.error("[mcp] empty holding not removed:", error.message);
}

/** False when row-level security hides the row from this app, for example after the user edited it. */
export async function deleteTransaction(client: SupabaseClient, userId: string, id: string) {
  const { data, error } = await client.from("transactions").delete().eq("user_id", userId).eq("id", id).select("id");
  if (error) throw new Error(`transactions: ${error.message}`);
  return Boolean(data?.length);
}

export async function readInrToAedRate(client: SupabaseClient) {
  return (await fetchRemoteInrToAedRate(client))?.rate ?? DEFAULT_INR_TO_AED_RATE;
}
