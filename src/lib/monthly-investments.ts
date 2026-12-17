import { USD_TO_AED } from "@/lib/constants";
import { getTransactionAmount, type PortfolioTransaction } from "@/lib/transactions";

export interface FundingHistory {
  platform: string;
  months: Record<string, number>;
  exclude: string[];
}

type Month = { key: string; total: number; amounts: Map<string, number> };

export function monthlyInvestments(
  transactions: PortfolioTransaction[],
  inrRate: number,
  today: string,
  history?: FundingHistory
) {
  const deposits = new Map<string, string>();
  const entries = new Map<string, Month>();
  const current = today.slice(0, 7);
  function add(key: string, platform: string, amount: number) {
    if (!(amount > 0) || !Number.isFinite(amount) || key > current) return;
    const month = entries.get(key) ?? { key, total: 0, amounts: new Map<string, number>() };
    month.amounts.set(platform, (month.amounts.get(platform) ?? 0) + amount);
    month.total += amount;
    entries.set(key, month);
  }

  const activity = transactions.filter(t => t.date <= today && !history?.exclude.includes(t.id));
  for (const t of activity) {
    if (t.type !== "deposit" || !t.amount) continue;
    const platform = t.platform.trim() || "Other";
    const first = deposits.get(platform);
    if (!first || t.date < first) deposits.set(platform, t.date);
  }
  // Use estimates only until the corresponding deposits are entered in Activity.
  if (history) {
    for (const [key, value] of Object.entries(history.months)) {
      if (!activity.some(t => t.type === "deposit" && t.platform.trim() === history.platform && t.date.startsWith(key))) {
        add(key, history.platform, value);
      }
    }
  }
  for (const t of activity) {
    const platform = t.platform.trim() || "Other";
    const first = deposits.get(platform);
    const month = t.date.slice(0, 7);
    // After funding starts, purchases may spend previously deposited cash.
    if (t.type === "buy") {
      if (first && month >= first.slice(0, 7)) continue;
      if (history?.platform === platform && Object.keys(history.months).some(key => key <= month)) continue;
    } else if (t.type !== "deposit") continue;
    const rate = t.currency === "AED" ? 1 : t.currency === "USD" ? USD_TO_AED : inrRate;
    add(month, platform, getTransactionAmount(t) * rate);
  }

  const result: Month[] = [];
  const start = [...entries.keys()].sort()[0];
  if (!start) return result;
  const cursor = new Date(start + "-01T00:00:00Z");
  for (let key = start; key <= current; key = cursor.toISOString().slice(0, 7)) {
    result.push(entries.get(key) ?? { key, total: 0, amounts: new Map() });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return result;
}

export function summarizeInvestments(months: Month[]) {
  const totals = new Map<string, number>();
  let total = 0;
  let active = 0;
  for (const month of months) {
    total += month.total;
    if (month.total > 0) active++;
    for (const [platform, value] of month.amounts) {
      totals.set(platform, (totals.get(platform) ?? 0) + value);
    }
  }
  return {
    total, active,
    average: total / (months.length || 1),
    activeAverage: total / (active || 1),
    platforms: [...totals].sort((a, b) => b[1] - a[1]),
  };
}
