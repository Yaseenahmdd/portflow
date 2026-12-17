import assert from "node:assert/strict";
import test from "node:test";
import { monthlyInvestments, summarizeInvestments } from "../src/lib/monthly-investments.ts";
import type { PortfolioTransaction } from "../src/lib/transactions.ts";

function entry(date: string, type: PortfolioTransaction["type"], amount: number, platform = "A"): PortfolioTransaction {
  return { id: date + platform, type, date, platform, assetName: "", ticker: "", currency: "AED",
    amount, price: amount, quantity: 1, notes: "" };
}

test("counts historical buys only before platform funding and includes idle months", () => {
  const rows = monthlyInvestments([
    entry("2025-12-12", "deposit", 300),
    entry("2025-12-01", "buy", 250),
    entry("2026-01-06", "buy", 30),
    entry("2026-01-06", "dividend", 20),
    entry("2026-03-01", "deposit", 200),
    { ...entry("2025-11-03", "buy", 1000), currency: "INR" },
    entry("2025-12-15", "buy", 160, "B"),
  ], 0.04, "2026-02-10");
  assert.deepEqual(rows.map(r => r.total), [40, 460, 0, 0]);
  assert.deepEqual(summarizeInvestments(rows), {
    total: 500, active: 2, average: 125, activeAverage: 250, platforms: [["A", 340], ["B", 160]],
  });
  assert.equal(summarizeInvestments(rows.slice(-2)).activeAverage, 0);
});

test("actual deposits replace estimates and balancing entries are excluded", () => {
  const rows = monthlyInvestments([
    entry("2026-01-02", "buy", 50),
    entry("2026-02-04", "deposit", 125),
    entry("2026-03-03", "deposit", 600),
  ], 0.04, "2026-03-15", {
    platform: "A", months: { "2026-01": 90, "2026-02": 100 }, exclude: ["2026-03-03A"],
  });
  assert.deepEqual(rows.map(r => r.total), [90, 125, 0]);
  assert.deepEqual(monthlyInvestments([], 0.04, "2026-01-01"), []);
});
