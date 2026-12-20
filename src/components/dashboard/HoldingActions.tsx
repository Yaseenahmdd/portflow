"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import HoldingModal from "@/components/HoldingModal";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import { useDeleteHolding } from "@/hooks/useDeleteHolding";
import type { Holding } from "@/lib/constants";
import { destructive, medium, tap } from "@/lib/haptics";

const BUTTON = "inline-flex min-h-11 items-center px-2.5 text-[13px] font-medium";

/** Edit and delete for phones, where the Holdings list has no row menu. */
export default function HoldingActions({ holding }: { holding: Holding }) {
  const router = useRouter();
  const { inrToAedRate, activityManagedHoldingIds, saveHolding } = useDashboardStateContext();
  const deleteHolding = useDeleteHolding();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <div className="-mr-2.5 flex items-center sm:hidden">
        {confirming ? (
          <>
            <button type="button" onClick={() => { tap(); setConfirming(false); }} className={`${BUTTON} text-text-secondary`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                destructive();
                if (deleteHolding(holding.id)) router.replace("/dashboard/holdings");
                else setConfirming(false);
              }}
              className={`${BUTTON} font-semibold text-accent-loss`}
            >
              Delete holding
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => { tap(); setEditing(true); }} className={`${BUTTON} text-text-secondary`}>
              Edit
            </button>
            <button type="button" onClick={() => { medium(); setConfirming(true); }} className={`${BUTTON} text-text-secondary`}>
              Delete
            </button>
          </>
        )}
      </div>
      {editing ? (
        <HoldingModal
          holding={holding}
          inrToAedRate={inrToAedRate}
          activityManaged={activityManagedHoldingIds.includes(holding.id)}
          onSave={(updated) => {
            saveHolding(updated);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}
