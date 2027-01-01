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
    <section className="e-card p-[18px]">
      <h2 className="text-[17px] font-semibold text-text-primary">
        Performance inception date
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-5 text-text-secondary">
        Where performance charts, XIRR and benchmarks begin.
      </p>
      <form className="mt-4 flex flex-wrap items-center gap-3" onSubmit={event => {
        event.preventDefault();
        void save(date);
      }}>
        <input type="date" required aria-label="Performance inception date"
          max={getDubaiDateKey(new Date())} value={date} disabled={saving}
          className="e-field w-auto max-w-full"
          onChange={event => {
            setDraft(event.target.value);
            setError("");
            setSaved(false);
          }}
        />
        <button type="submit" disabled={saving || !date}
          className="e-button e-button-primary">
          Save date
        </button>
        <button type="button" disabled={saving || (!performanceStart && !date)}
          className="e-button e-button-secondary"
          onClick={() => void save(null)}>
          Use full history
        </button>
      </form>
      <p role="status" className="mt-3 text-xs text-text-secondary">
        {saving ? "Saving…" : saved ? "Saved. " : ""}
        {!saving && (performanceStart
          ? "Performance starts " + formatDate(performanceStart) + "."
          : "")}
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
