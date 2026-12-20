import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";

/** Deletes a holding unless Activity manages it. Returns whether it was deleted. */
export function useDeleteHolding() {
  const { transactions, deleteHolding } = useDashboardStateContext();

  return (holdingId: string) => {
    if (transactions.some((transaction) => transaction.holdingId === holdingId)) {
      window.alert("Delete this holding's Activity entries first. Its position is managed by Activity.");
      return false;
    }
    deleteHolding(holdingId);
    return true;
  };
}
