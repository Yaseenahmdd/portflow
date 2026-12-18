import { accountKey, getAedRate, postCashMovement } from "@/lib/cash-balances";
import type { Currency, Holding } from "@/lib/constants";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";
import type { PortfolioTransaction } from "@/lib/transactions";
import { daysBetween, xirrPercent, type DatedFlow } from "@/lib/xirr";

type CashHolding = Pick<Holding, "assetClass" | "platform" | "currency">;
type CashAccount = { balance: number; currency: Currency };
type Valuation = { date: string; value: number; flows: DatedFlow[] };

export interface WeightedReturns {
  points: { date: string; twrPercent: number | null }[];
  twrPercent: number | null;
  xirrPercent: number | null;
  openingAed: number | null;
  closingAed: number | null;
  notes: string[];
}

/**
 * Snapshots contain securities and manually held cash. Replay the full ledger
 * through each close, even for a short range, to carry in uninvested cash.
 * Only external flows after the opening close enter the return calculation.
 */
export function getWeightedReturns(
  snapshots: PortfolioSnapshot[],
  transactions: PortfolioTransaction[],
  inrToAedRate: number,
  holdings: CashHolding[] = []
): WeightedReturns {
  const notes = new Set<string>();
  const represented = new Set(holdings.filter(h => h.assetClass === "Cash")
    .map(h => accountKey(h.platform, h.currency)));
  const accounts = new Map<string, CashAccount>();
  const trades = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const closes = [...snapshots].sort((a, b) => a.snapshotDate.localeCompare(b.snapshotDate));
  const valuations: Valuation[] = [];
  let cursor = 0;
  let inferred = 0;
  const adjustments: string[] = [];
  let invalid = false;
  let inr = inrToAedRate;
  let hasInr = holdings.some(h => h.currency === "INR");

  for (const snapshot of closes) {
    const date = snapshot.snapshotDate;
    const flows: DatedFlow[] = [];
    let hasTrade = false;
    while (cursor < trades.length && trades[cursor].date <= date) {
      const day = trades[cursor].date;
      let external = 0;
      const purchases = new Map<string, number>();
      // Net the whole day before inferring funding so order within a day is immaterial.
      while (cursor < trades.length && trades[cursor].date === day) {
        const t = trades[cursor++];
        if (t.currency === "INR") hasInr = true;
        if (t.currency === "INR" && t.fxRateToAed && t.fxRateToAed > 0) inr = t.fxRateToAed;
        if (t.type === "deposit" || t.type === "withdrawal") {
          const sign = t.type === "deposit" ? 1 : -1;
          external += sign * (t.amount ?? 0) * getAedRate(t.currency, inr);
          if (t.currency === "INR" && !t.fxRateToAed) notes.add("Some INR flows use an estimated exchange rate.");
        }
        if (t.type === "buy" || t.type === "sell") hasTrade = true;
        postCashMovement(t, (platform, currency, amount) => {
          const id = accountKey(platform, currency);
          if (represented.has(id)) return;
          const account = accounts.get(id) ?? { currency, balance: 0 };
          account.balance += amount;
          accounts.set(id, account);
          if (t.type === "buy") purchases.set(id, (purchases.get(id) ?? 0) - amount);
        });
      }
      for (const [key, cost] of purchases) {
        const account = accounts.get(key)!;
        const shortfall = Math.min(cost, -account.balance);
        if (shortfall <= 1e-7) continue;
        account.balance += shortfall;
        external += shortfall * getAedRate(account.currency, inr);
        inferred++;
      }
      if (Math.abs(external) > 1e-7) flows.push({ date: day, amount: external });
    }
    let value = snapshot.totalValueAed;
    for (const { balance, currency } of accounts.values()) {
      if (currency === "INR" && Math.abs(balance) > 0.005) {
        notes.add("INR cash uses recorded rates where available and a fallback rate otherwise.");
      }
      if (balance < -0.01) notes.add("A reconstructed cash balance is negative. Check for missing funding or FX entries.");
      value += balance * getAedRate(currency, inr);
    }
    // Older snapshots can include a position before its ledger history starts.
    // Reconcile the change in holdings only. Never post an inferred entry to
    // cash or to the user's ledger. Recorded deposits already affect cash.
    const previous = closes[valuations.length - 1];
    if (previous && !hasTrade && !represented.size &&
        Math.abs(snapshot.totalInvestedAed - previous.totalInvestedAed) > 0.01) {
      // INR lots without a purchase FX rate are revalued by the holdings
      // summary. Small cost changes can therefore occur even on quiet days.
      const costChange = snapshot.totalInvestedAed - previous.totalInvestedAed;
      const valueChange = snapshot.totalValueAed - previous.totalValueAed;
      if (hasInr && snapshot.holdingsCount === previous.holdingsCount &&
          Math.abs(costChange) <= previous.totalInvestedAed * 0.005) {
        notes.add("Small cost changes without trades are treated as INR exchange rate movements.");
      } else if (Math.abs(valueChange - costChange) < Math.abs(valueChange) && flows.length === 0) {
        // Only estimate a flow if the corresponding move in the holdings
        // supports it. A cost-only correction must not manufacture a loss.
        flows.push({ date, amount: costChange });
        adjustments.push(date);
      } else if (Math.abs(valueChange - costChange) < Math.abs(valueChange)) {
        // The ledger may already include the money behind the unexplained
        // position change. Don't count it twice or guess which broker paid.
        invalid = true;
        notes.add(`${date}: recorded cash flows overlap a change in cost with no matching trade.`);
      } else {
        notes.add(`${date}: treated an unmatched change in cost as a cost correction.`);
      }
    }
    if (!Number.isFinite(value) || value < 0) {
      invalid = true;
      notes.add("A portfolio valuation is missing or negative.");
    }
    valuations.push({ date, value, flows });
  }
  if (adjustments.length) {
    notes.add(`Estimated capital movements from changes in investment cost on ${adjustments.join(", ")}. No matching trades were recorded.`);
    // Don't quote performance when every interval relies on an unexplained change.
    if (adjustments.length === valuations.length - 1) {
      invalid = true;
      notes.add("Every interval requires an estimated capital movement. Check the missing trades.");
    }
  }
  if (inferred) notes.add(`Estimated funding for ${inferred} purchase shortfall${inferred === 1 ? "" : "s"} by account and date.`);
  if (represented.size) notes.add("Cash holdings are assumed to be included in each saved valuation.");
  const first = valuations[0];
  const last = valuations.at(-1);
  const investorFlows: DatedFlow[] = [];
  let growth: number | null = invalid ? null : 1;
  let started = false;
  const points = valuations.map(({ date, value, flows }, index) => {
    if (index === 0) {
      investorFlows.push({ date, amount: -value });
    } else {
      const previous = valuations[index - 1];
      const days = daysBetween(previous.date, date);
      let capital = previous.value;
      let net = 0;
      for (const flow of flows) {
        investorFlows.push({ date: flow.date, amount: -flow.amount });
        net += flow.amount;
        // End-of-day flows have zero weight. Use Modified Dietz only for
        // intervening cash flows when we lack a valuation on their date.
        if (flow.date !== date && days > 0) {
          capital += flow.amount * daysBetween(flow.date, date) / days;
          notes.add("TWR uses Modified Dietz where a cash flow falls between saved valuations.");
        }
      }
      const gain = value - previous.value - net;
      if (growth !== null && days > 0 && capital > 0) {
        const factor = 1 + gain / capital;
        growth = factor >= -1e-10 && Number.isFinite(factor) ? growth * Math.max(0, factor) : null;
        started = true;
      } else if (Math.abs(gain) > 0.005 || days <= 0) {
        growth = null;
      }
    }
    return { date, twrPercent: growth === null ? null : (growth - 1) * 100 };
  });
  if (last) investorFlows.push({ date: last.date, amount: last.value });
  const twrPercent = started ? points.at(-1)?.twrPercent ?? null : null;
  const annual = invalid ? null : xirrPercent(investorFlows);
  if (valuations.length < 2) notes.add("Two closing valuations are needed.");
  else if (!invalid) {
    if (twrPercent === null) notes.add("TWR needs a positive opening balance for each invested interval.");
    if (annual === null) notes.add("No unique annual rate could be determined from these cash flows.");
  }
  return {
    points, twrPercent, xirrPercent: annual,
    openingAed: first?.value ?? null, closingAed: last?.value ?? null, notes: [...notes],
  };
}
