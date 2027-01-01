import type { Holding } from "@/lib/constants";
import { normalizeHoldings } from "@/lib/holdings-normalize";
import { fetchRemoteHoldings, upsertRemoteHoldings, deleteRemoteHolding } from "@/lib/holdings-store";
import { fetchRemoteInrToAedRate } from "@/lib/market-rates";
import { createClient } from "@/lib/supabase/client";

export const DEFAULT_INR_TO_AED_RATE = 0.044;
export const DEFAULT_FX_UPDATED_AT: string | null = null;

export function getHoldingsStorageKey(userId: string) {
  return `portflow-holdings-${userId}`;
}

export function getRateStorageKey(userId: string) {
  return `portflow-inr-aed-rate-${userId}`;
}

export function getFxUpdatedAtStorageKey(userId: string) {
  return `portflow-inr-aed-rate-updated-at-${userId}`;
}

function parseStoredHoldings(raw: string | null): Holding[] | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Holding[];
    return normalizeHoldings(parsed).normalized;
  } catch {
    return null;
  }
}

function parseStoredRate(raw: string | null) {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_INR_TO_AED_RATE;
}

function parseStoredTimestamp(raw: string | null) {
  if (!raw) {
    return DEFAULT_FX_UPDATED_AT;
  }

  const timestamp = new Date(raw).getTime();
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : DEFAULT_FX_UPDATED_AT;
}

export interface LocalDashboardState {
  holdings: Holding[] | null;
  inrToAedRate: number;
  fxUpdatedAt: string | null;
}

/**
 * Read the last saved dashboard state from this device, synchronously, so the
 * dashboard can draw the cached numbers before any network request returns.
 */
export function readLocalDashboardState(userId: string): LocalDashboardState {
  return {
    holdings: parseStoredHoldings(localStorage.getItem(getHoldingsStorageKey(userId))),
    inrToAedRate: parseStoredRate(localStorage.getItem(getRateStorageKey(userId))),
    fxUpdatedAt: parseStoredTimestamp(localStorage.getItem(getFxUpdatedAtStorageKey(userId))),
  };
}

export interface RemoteDashboardState {
  /** Holdings from the database, or null when this device's copy should stay. */
  holdings: Holding[] | null;
  rate: { rate: number; fetchedAt: string | null } | null;
}

/**
 * Fetch the FX rate and holdings from Supabase at the same time. When the
 * database has no holdings yet, this device's copy is uploaded and kept.
 */
export async function syncDashboardStateFromRemote(
  userId: string,
  localHoldings: Holding[] | null
): Promise<RemoteDashboardState> {
  const supabase = createClient();
  const [rateResult, holdingsResult] = await Promise.allSettled([
    fetchRemoteInrToAedRate(supabase),
    fetchRemoteHoldings(supabase, userId),
  ]);

  const rate = rateResult.status === "fulfilled" ? rateResult.value ?? null : null;
  if (rate) {
    persistDashboardRate(userId, rate.rate);
    persistFxUpdatedAt(userId, rate.fetchedAt);
  }

  if (holdingsResult.status === "rejected") {
    return { holdings: null, rate };
  }

  const remoteHoldings = holdingsResult.value;
  if (remoteHoldings && remoteHoldings.length > 0) {
    const { normalized, changed } = normalizeHoldings(remoteHoldings);
    persistLocalHoldings(userId, normalized);

    if (changed) {
      await upsertRemoteHoldings(supabase, userId, normalized).catch(() => undefined);
    }

    return { holdings: normalized, rate };
  }

  if (remoteHoldings && localHoldings) {
    await upsertRemoteHoldings(supabase, userId, localHoldings).catch(() => undefined);
  }

  return { holdings: null, rate };
}

export function persistLocalHoldings(userId: string, holdings: Holding[]) {
  localStorage.setItem(getHoldingsStorageKey(userId), JSON.stringify(holdings));
}

export function persistDashboardRate(userId: string, inrToAedRate: number) {
  localStorage.setItem(getRateStorageKey(userId), String(inrToAedRate));
}

export function persistFxUpdatedAt(userId: string, fxUpdatedAt: string | null) {
  if (!fxUpdatedAt) {
    localStorage.removeItem(getFxUpdatedAtStorageKey(userId));
    return;
  }

  localStorage.setItem(getFxUpdatedAtStorageKey(userId), fxUpdatedAt);
}

export async function syncDashboardHoldingsFromRemote(userId: string) {
  const supabase = createClient();
  const remoteHoldings = await fetchRemoteHoldings(supabase, userId);

  if (!remoteHoldings) {
    return null;
  }

  const { normalized, changed } = normalizeHoldings(remoteHoldings);

  if (changed) {
    await upsertRemoteHoldings(supabase, userId, normalized);
  }

  return normalized;
}

export async function upsertRemoteHoldingsState(userId: string, holdings: Holding[]) {
  const supabase = createClient();
  await upsertRemoteHoldings(supabase, userId, holdings);
}

export async function deleteRemoteHoldingState(userId: string, id: string) {
  const supabase = createClient();
  await deleteRemoteHolding(supabase, userId, id);
}
