export interface DatedFlow {
  date: string;
  amount: number;
}

export function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** Annualised percent, investor signs. Solve in log(1 + rate) to stay above -100%. */
export function xirrPercent(flows: DatedFlow[]): number | null {
  const sums = new Map<string, number>();
  for (const { date, amount } of flows) {
    if (!Number.isFinite(amount) || !Number.isFinite(Date.parse(date))) return null;
    sums.set(date, (sums.get(date) ?? 0) + amount);
  }
  const dates = [...sums.keys()].filter(d => sums.get(d) !== 0).sort();
  if (dates.length < 2) return null;
  const terms = dates.map(date => ({
    years: daysBetween(dates[0], date) / 365,
    amount: sums.get(date)!,
  }));
  const changes = terms.filter((t, i) => i && Math.sign(t.amount) !== Math.sign(terms[i - 1].amount)).length;
  if (!changes) return null;
  const value = (rate: number) => {
    // Scale all terms equally to keep exponents non-positive for long histories.
    const origin = rate < 0 ? terms[terms.length - 1].years : 0;
    return terms.reduce((sum, term) => sum + term.amount * Math.exp((origin - term.years) * rate), 0);
  };
  // Ordinary contribution schedules have a unique root. For irregular withdrawals,
  // check for multiple sign crossings instead of arbitrarily choosing one.
  let low = -24;
  let high = 24;
  if (changes > 1) {
    let bracket: [number, number] | undefined;
    let prev = low;
    let sign = Math.sign(value(prev));
    for (let r = low + 1 / 64; r <= high; r += 1 / 64) {
      const next = Math.sign(value(r));
      if (next === 0) continue;
      if (next !== sign) {
        if (bracket) return null;
        bracket = [prev, r];
      }
      prev = r;
      sign = next;
    }
    if (!bracket) return null;
    [low, high] = bracket;
  }
  const sign = Math.sign(value(low));
  if (sign === Math.sign(value(high))) return null;
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2;
    const net = value(mid);
    if (net === 0) return Math.expm1(mid) * 100;
    if (Math.sign(net) === sign) low = mid;
    else high = mid;
  }
  return Math.expm1((low + high) / 2) * 100;
}
