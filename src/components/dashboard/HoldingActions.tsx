"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import HoldingModal from "@/components/HoldingModal";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import { useDeleteHolding } from "@/hooks/useDeleteHolding";
import type { Holding } from "@/lib/constants";

const BUTTON = "app-press inline-flex min-h-11 items-center px-2.5 text-[16px]";

/** Edit and delete on a holding's page. */
export default function HoldingActions({ holding }: { holding: Holding }) {
  const router = useRouter();
  const { inrToAedRate, activityManagedHoldingIds, saveHolding } = useDashboardStateContext();
  const deleteHolding = useDeleteHolding();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <div className="-mr-2.5 flex items-center">
        {confirming ? (
          <>
            <button type="button" onClick={() => { setConfirming(false); }} className={`${BUTTON} text-accent`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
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
            <button type="button" onClick={() => { setEditing(true); }} className={`${BUTTON} text-accent`}>
              Edit
            </button>
            <button type="button" onClick={() => { setConfirming(true); }} className={`${BUTTON} text-accent-loss`}>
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
