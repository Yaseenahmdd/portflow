import { addDays, isDateKey } from "@/lib/mcp/periods";
import { filterSnapshotsByRange, type HistoryRange } from "@/lib/portfolio-analytics";
import type { PortfolioSnapshot } from "@/lib/portfolio-snapshots";

export const PERFORMANCE_KEY = "portflow_performance_start";

export function readPerformanceStart(value: unknown, today: string): string | null {
  return typeof value === "string" && isDateKey(value) && value <= today ? value : null;
}

// The saved preference takes precedence over an optional account-specific
// default. Explicitly choosing full history must survive subsequent sign-ins.
export function accountPerformanceStart(
  userId: string, preference: unknown, today: string, config?: string
) {
  if (preference === "full") return null;
  const saved = readPerformanceStart(preference, today);
  if (saved || !config) return saved;
  try {
    const preset = JSON.parse(config);
    return preset?.userId === userId ? readPerformanceStart(preset.date, today) : null;
  } catch {
    return null;
  }
}

/** Keep the prior close to measure day one. If unavailable, start at the
 * first actual close on or after inception, never a stale earlier valuation. */
export function performanceHistory(snapshots: PortfolioSnapshot[], start: string | null) {
  const sorted = filterSnapshotsByRange(snapshots, "ALL");
  if (!start) return sorted;
  const opening = addDays(start, -1);
  return sorted.filter(s => s.snapshotDate >= opening);
}

export function performanceRange(
  history: PortfolioSnapshot[], range: HistoryRange, start: string | null
) {
  const filteredSnapshots = filterSnapshotsByRange(history, range);
  const includeOpeningGain = range === "ALL" && !start;
  const opening = filteredSnapshots[0]?.snapshotDate;
  return {
    filteredSnapshots,
    includeOpeningGain,
    activityStart: includeOpeningGain || !opening ? null : addDays(opening, 1),
    periodLabel: range === "ALL" ? (start ? "Since inception" : "All-time") : range,
  };
}
