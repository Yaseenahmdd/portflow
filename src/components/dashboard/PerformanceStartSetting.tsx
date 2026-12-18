"use client";

import { useState } from "react";
import { useDashboardStateContext } from "./DashboardStateProvider";
import { getDubaiDateKey } from "@/lib/portfolio-analytics";
import { addDays } from "@/lib/mcp/periods";

export default function PerformanceStartSetting() {
  const { performanceStart, savePerformanceStart, snapshots } = useDashboardStateContext();
  const [draft, setDraft] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const date = draft ?? performanceStart ?? "";
  const opening = date && snapshots.find(s => s.snapshotDate >= addDays(date, -1));

  async function save(next: string | null) {
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      await savePerformanceStart(next);
      setDraft(undefined);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the date.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="glass-card p-6 sm:p-7">
      <h2 className="font-display text-xl font-semibold tracking-[-0.03em] text-text-primary">
        Performance inception date
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-5 text-text-secondary">
        Set the start of performance charts, XIRR and benchmark comparisons. Earlier holdings carry forward.
        Your transactions and lifetime profit stay unchanged.
      </p>
      <form className="mt-4 flex flex-wrap items-center gap-3" onSubmit={event => {
        event.preventDefault();
        void save(date);
      }}>
        <input type="date" required aria-label="Performance inception date"
          max={getDubaiDateKey(new Date())} value={date} disabled={saving}
          className="min-h-11 max-w-full rounded-xl border border-border-default bg-bg-card px-3 text-sm text-text-primary"
          onChange={event => {
            setDraft(event.target.value);
            setError("");
            setSaved(false);
          }}
        />
        <button type="submit" disabled={saving || !date}
          className="min-h-11 rounded-full bg-accent-violet px-5 text-sm font-semibold text-white disabled:opacity-50">
          Save date
        </button>
        <button type="button" disabled={saving || (!performanceStart && !date)}
          className="min-h-11 rounded-full border border-border-default px-4 text-sm font-medium text-text-primary disabled:opacity-50"
          onClick={() => void save(null)}>
          Use full history
        </button>
      </form>
      <p role="status" className="mt-3 text-xs text-text-secondary">
        {saving ? "Saving…" : saved ? "Saved. " : ""}
        {!saving && (performanceStart
          ? "Performance starts " + formatDate(performanceStart) + "."
          : "Using full history.")}
      </p>
      {date && !saving && (
        <p className="mt-1 text-xs text-text-muted">
          {opening && snapshots.at(-1)?.snapshotDate !== opening.snapshotDate
            ? "Opening balance from " + formatDate(opening.snapshotDate) + "."
            : "This date needs more history to calculate returns."}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-accent-loss">{error}</p>}
    </section>
  );
}

function formatDate(date: string) {
  return new Date(date + "T00:00:00").toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
  });
}
