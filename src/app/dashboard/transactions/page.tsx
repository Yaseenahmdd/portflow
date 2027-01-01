"use client";

import { useMemo, useState } from "react";
import AssetLogo from "@/components/AssetLogo";
import SwipeRow from "@/components/SwipeRow";
import TransactionModal from "@/components/TransactionModal";
import type { LedgerHoldingIssue } from "@/lib/ledger-holdings";
import CashAccountsCard from "@/components/dashboard/CashAccountsCard";
import MonthlyInvestments from "@/components/dashboard/MonthlyInvestments";
import { useDashboardStateContext } from "@/components/dashboard/DashboardStateProvider";
import { PLATFORM_OPTIONS } from "@/lib/constants";
import { reconcileHoldingsFromLedger } from "@/lib/ledger-holdings";
import {
  getTransactionAmount,
  TRANSACTION_TYPE_LABELS,
  transactionsFromHoldingPurchases,
  type PortfolioTransaction,
  type TransactionType,
} from "@/lib/transactions";
import { formatOrMask } from "@/lib/utils";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";

/** One line on how to fix each kind of Activity entry that holds holdings back. */
const ISSUE_FIXES: Record<LedgerHoldingIssue["kind"], string> = {
  unlinked: "Open it and choose its holding",
  "missing-holding": "Link it to another holding, or delete it",
  currency: "Set its currency to match the holding",
  oversold: "Add the earlier buy, or correct the quantity or date",
};

const FILTERS: Array<{ label: string; value: "all" | TransactionType }> = [
  { label: "All", value: "all" },
  { label: "Buys", value: "buy" },
  { label: "Sells", value: "sell" },
  { label: "Income", value: "dividend" },
  { label: "Cash", value: "deposit" },
];

function transactionTitle(transaction: PortfolioTransaction) {
  if (transaction.type === "fx") {
    return `${transaction.currency} → ${transaction.targetCurrency || "—"}`;
  }
  return transaction.assetName || transaction.ticker || TRANSACTION_TYPE_LABELS[transaction.type];
}

function transactionDetail(transaction: PortfolioTransaction) {
  if (transaction.type === "buy" || transaction.type === "sell") {
    return `${transaction.quantity || 0} × ${transaction.price || 0} ${transaction.currency}`;
  }
  if (transaction.type === "split") return `${transaction.splitRatio || 0}-for-1`;
  if (transaction.type === "fx") {
    return `${transaction.amount || 0} ${transaction.currency} → ${transaction.targetAmount || 0} ${transaction.targetCurrency || ""}`;
  }
  return transaction.platform;
}

const TRANSACTION_SYMBOLS: Record<TransactionType, string> = {
  buy: "B",
  sell: "S",
  dividend: "D",
  deposit: "+",
  withdrawal: "−",
  fee: "F",
  split: "S",
  fx: "↔",
};

function transactionDirection(type: TransactionType) {
  if (["sell", "dividend", "deposit"].includes(type)) return 1;
  if (["buy", "withdrawal", "fee", "fx"].includes(type)) return -1;
  return 0;
}

function transactionDisplayAmount(transaction: PortfolioTransaction) {
  if (transaction.type === "sell") {
    return Math.max(
      0,
      (transaction.quantity || 0) * (transaction.price || 0) - (transaction.fees || 0)
    );
  }
  return getTransactionAmount(transaction);
}

function formatActivityGroupDate(date: string) {
  const activityDate = new Date(`${date}T00:00:00`);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;

  if (date === todayKey) return "Today";
  if (date === yesterdayKey) return "Yesterday";
  return activityDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export default function TransactionsPage() {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const {
    holdings,
    setHoldings,
    inrToAedRate,
    isAmountsVisible,
    transactions,
    transactionsMounted,
    transactionSyncWarning,
    saveTransaction,
    deleteTransaction,
    importTransactions,
    activityEngineReady,
    activityManagedHoldingIds,
    activityReconciliation: reconciliation,
    cash,
    summary,
  } = useDashboardStateContext();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PortfolioTransaction | null>(null);
  const [filter, setFilter] = useState<"all" | TransactionType>("all");
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);

  const purchaseImport = useMemo(() => {
    const existingIds = new Set(transactions.map((transaction) => transaction.id));
    // Purchases on these holdings came from recorded trades, so importing them would count them twice.
    const recordedHoldingIds = new Set(
      transactions.filter((item) => ["buy", "sell", "split"].includes(item.type)).map((item) => item.holdingId)
    );
    const all = transactionsFromHoldingPurchases(holdings.filter((holding) => !recordedHoldingIds.has(holding.id)));
    return {
      additions: all.filter((transaction) => !existingIds.has(transaction.id)),
      alreadyImported: all.filter((transaction) => existingIds.has(transaction.id)).length,
      total: all.length,
    };
  }, [holdings, transactions]);

  const filteredTransactions = useMemo(() => {
    if (filter === "all") return transactions;
    if (filter === "deposit") {
      return transactions.filter((transaction) =>
        ["deposit", "withdrawal", "fee", "fx"].includes(transaction.type)
      );
    }
    return transactions.filter((transaction) => transaction.type === filter);
  }, [filter, transactions]);

  const groupedTransactions = useMemo(() => {
    const groups: Array<{ date: string; entries: PortfolioTransaction[] }> = [];
    for (const transaction of filteredTransactions) {
      const latest = groups[groups.length - 1];
      if (latest?.date === transaction.date) latest.entries.push(transaction);
      else groups.push({ date: transaction.date, entries: [transaction] });
    }
    return groups;
  }, [filteredTransactions]);

  const totals = useMemo(() => {
    let buys = 0;
    let sells = 0;
    let income = 0;
    for (const transaction of transactions) {
      if (transaction.type === "buy") buys += 1;
      if (transaction.type === "sell") sells += 1;
      if (transaction.type === "dividend") income += 1;
    }
    return { buys, sells, income };
  }, [transactions]);

  const holdingsById = useMemo(() => new Map(holdings.map((holding) => [holding.id, holding])), [holdings]);

  const accountOptions = useMemo(
    () => [
      ...PLATFORM_OPTIONS,
      ...holdings.map((holding) => holding.platform),
      ...transactions.map((transaction) => transaction.platform),
    ],
    [holdings, transactions]
  );

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  function prepareTransaction(transaction: PortfolioTransaction) {
    const now = new Date().toISOString();
    return {
      ...transaction,
      id: transaction.id || crypto.randomUUID(),
      createdAt: transaction.createdAt || now,
      updatedAt: now,
      fxRateToAed:
        transaction.currency === "INR"
          ? transaction.fxRateToAed || inrToAedRate
          : transaction.fxRateToAed,
    };
  }

  function handleSaveTransaction(transaction: PortfolioTransaction) {
    const prepared = prepareTransaction(transaction);
    const nextTransactions = transactions.some((item) => item.id === prepared.id)
      ? transactions.map((item) => (item.id === prepared.id ? prepared : item))
      : [...transactions, prepared];
    const nextManagedIds = new Set(activityManagedHoldingIds);
    const previous = transactions.find((item) => item.id === prepared.id);
    if (prepared.holdingId) nextManagedIds.add(prepared.holdingId);
    if (previous?.holdingId) nextManagedIds.add(previous.holdingId);
    const nextReconciliation = reconcileHoldingsFromLedger(
      holdings,
      nextTransactions,
      inrToAedRate,
      nextManagedIds
    );

    if (nextReconciliation.issues.length) {
      return nextReconciliation.issues[0].message;
    }

    saveTransaction(prepared);
    setHoldings(nextReconciliation.nextHoldings);
    closeModal();
    return null;
  }

  function handleDeleteTransaction(transaction: PortfolioTransaction) {
    if (!window.confirm("Delete this transaction?")) return;

    const nextManagedIds = new Set(activityManagedHoldingIds);
    if (transaction.holdingId) nextManagedIds.add(transaction.holdingId);
    const nextReconciliation = reconcileHoldingsFromLedger(
      holdings,
      transactions.filter((item) => item.id !== transaction.id),
      inrToAedRate,
      nextManagedIds
    );
    if (nextReconciliation.issues.length) {
      window.alert(nextReconciliation.issues[0].message);
      return;
    }
    setHoldings(nextReconciliation.nextHoldings);

    deleteTransaction(transaction.id);
  }

  if (!transactionsMounted || !activityEngineReady) {
    return <div className="skeleton h-[30rem] rounded-2xl" />;
  }

  const openEditor = (transaction: PortfolioTransaction | null) => {
    setOpenRowId(null);
    setEditing(transaction);
    setModalOpen(true);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex items-center gap-2">
        <div
          className="e-segmented flex-1 sm:max-w-md"
          role="radiogroup"
          aria-label="Show"
        >
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={filter === item.value}
              onClick={() => {
                setFilter(item.value);
                setOpenRowId(null);
              }}
              className="!px-1"
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex-1 max-sm:hidden" />
        {purchaseImport.additions.length ? (
          <button
            type="button"
            onClick={() => setImportPreviewOpen(true)}
            className="e-button e-button-secondary max-sm:hidden"
          >
            Import existing purchases
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => openEditor(null)}
          className="app-press grid h-[38px] w-[38px] shrink-0 place-items-center rounded-xl bg-accent-violet text-white sm:w-auto sm:px-4"
          aria-label="Add transaction"
        >
          <span className="flex items-center gap-1.5">
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden="true">
              <path strokeLinecap="round" d="M12 5v14M5 12h14" />
            </svg>
            <span className="text-[15px] font-semibold max-sm:hidden">Add transaction</span>
          </span>
        </button>
      </div>

      {purchaseImport.additions.length ? (
        <button
          type="button"
          onClick={() => setImportPreviewOpen(true)}
          className="app-press e-card flex h-12 w-full items-center justify-between px-4 text-[15px] text-text-primary sm:hidden"
        >
          Import {purchaseImport.additions.length} existing purchase{purchaseImport.additions.length === 1 ? "" : "s"}
          <span className="text-text-secondary">›</span>
        </button>
      ) : null}

      {transactionSyncWarning ? (
        <div className="rounded-2xl bg-accent-amber/10 px-4 py-3 text-sm text-text-primary">
          {transactionSyncWarning}
        </div>
      ) : null}

      {importMessage ? (
        <div className="rounded-2xl bg-accent-gain-bg px-4 py-3 text-sm text-accent-gain">
          {importMessage}
        </div>
      ) : null}

      {activityEngineReady && reconciliation.issues.length ? (
        <section id="needs-review" aria-label="Entries to fix" className="overflow-hidden rounded-2xl bg-accent-amber/10">
          <h2 className="px-4 pb-1 pt-3.5 text-[15px] font-semibold text-text-primary">
            {reconciliation.issues.length} {reconciliation.issues.length === 1 ? "entry" : "entries"} to fix
          </h2>
          <ul>
            {reconciliation.issues.map((issue) => {
              const transaction = transactions.find((item) => item.id === issue.transactionId);
              return (
                <li key={`${issue.transactionId}-${issue.message}`} className="border-t border-accent-amber/15 first:border-t-0">
                  <button
                    type="button"
                    disabled={!transaction}
                    onClick={() => transaction && openEditor(transaction)}
                    className="app-press flex w-full items-center gap-3 px-4 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] text-text-primary">{issue.message}</span>
                      <span className="mt-0.5 block text-[12px] text-text-secondary">{ISSUE_FIXES[issue.kind]}</span>
                    </span>
                    {transaction ? <span className="text-[17px] text-text-muted" aria-hidden="true">›</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <section aria-label="Activity summary" className="e-card p-[18px]">
          <div className="text-[13px] font-medium text-text-secondary">Realized P/L</div>
          <div className={`mt-1 text-[28px] font-extrabold leading-9 tracking-[-0.03em] tabular-nums ${
            reconciliation.realizedGainAed > 0 ? "text-accent-gain" : reconciliation.realizedGainAed < 0 ? "text-accent-loss" : "text-text-primary"
          }`}>
            {formatOrMask(convertAed(reconciliation.realizedGainAed), displayCurrency, isAmountsVisible)}
          </div>
          <div className="mt-3 grid grid-cols-3 border-t border-border-subtle pt-3 tabular-nums">
            {[
              ["Buys", totals.buys],
              ["Sells", totals.sells],
              ["Income", totals.income],
            ].map(([label, count]) => (
              <div key={label}>
                <div className="text-[12px] text-text-secondary">{label}</div>
                <div className="mt-0.5 text-[16px] font-bold text-text-primary">{count}</div>
              </div>
            ))}
          </div>
        </section>

        <CashAccountsCard
          cash={cash}
          portfolioValueAed={summary.totalValue}
          isAmountsVisible={isAmountsVisible}
          showNetWorth={false}
          collapsibleOnMobile
        />
      </div>

      {activityEngineReady && <MonthlyInvestments />}

      <section aria-label="Ledger" className="space-y-3">
        {filteredTransactions.length ? (
          groupedTransactions.map((group) => (
            <div key={group.date}>
              <h2 className="ledger-kicker px-4 pb-1.5">{formatActivityGroupDate(group.date)}</h2>
              <div className="e-card overflow-hidden">
                {group.entries.map((transaction, index) => {
                  const direction = transactionDirection(transaction.type);
                  const displayAmount = transactionDisplayAmount(transaction);
                  const amountTone = direction > 0 ? "text-accent-gain" : "text-text-primary";
                  const holding = transaction.holdingId ? holdingsById.get(transaction.holdingId) : undefined;
                  return (
                    <div
                      key={transaction.id}
                      className={index ? "relative before:absolute before:left-16 before:right-0 before:top-0 before:z-10 before:h-px before:bg-border-subtle" : ""}
                    >
                      <SwipeRow
                        label={`${transactionTitle(transaction)}, ${TRANSACTION_TYPE_LABELS[transaction.type]}. Edit`}
                        open={openRowId === transaction.id}
                        onOpenChange={(open) => setOpenRowId(open ? transaction.id : null)}
                        onSelect={() => {
                          if (openRowId) {
                            setOpenRowId(null);
                            return;
                          }
                          openEditor(transaction);
                        }}
                        onEdit={() => openEditor(transaction)}
                        onDelete={() => {
                          setOpenRowId(null);
                          handleDeleteTransaction(transaction);
                        }}
                      >
                        {holding ? (
                          <AssetLogo holding={holding} />
                        ) : (
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bg-elevated text-[14px] font-bold text-text-secondary" aria-hidden="true">
                            {TRANSACTION_SYMBOLS[transaction.type]}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[16px] font-semibold text-text-primary">{transactionTitle(transaction)}</span>
                          <span className="block truncate text-[13px] text-text-secondary">
                            {TRANSACTION_TYPE_LABELS[transaction.type]} · {transactionDetail(transaction)}
                          </span>
                          {transaction.addedBy ? (
                            <span className="block truncate text-[12px] text-text-muted">Added by {transaction.addedBy}</span>
                          ) : null}
                        </span>
                        <span className="shrink-0 text-right tabular-nums">
                          <span className={`block text-[16px] font-semibold ${amountTone}`}>
                            {transaction.type === "split"
                              ? "—"
                              : `${direction > 0 ? "+" : direction < 0 ? "−" : ""}${formatOrMask(displayAmount, transaction.currency, isAmountsVisible)}`}
                          </span>
                          <span className="block max-w-28 truncate text-[13px] text-text-secondary">{transaction.platform}</span>
                        </span>
                      </SwipeRow>
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        ) : (
          <div className="e-card px-6 py-12 text-center">
            <div className="text-[17px] font-semibold text-text-primary">No transactions yet</div>
            <p className="mx-auto mt-1 max-w-md text-[14px] text-text-secondary">
              {purchaseImport.total
                ? "Import your existing purchase history or add your first entry manually."
                : "Add your first entry to begin building an auditable portfolio history."}
            </p>
            {purchaseImport.total ? (
              <button type="button" onClick={() => setImportPreviewOpen(true)} className="e-button e-button-primary mt-4">
                Preview {purchaseImport.additions.length} purchase{purchaseImport.additions.length === 1 ? "" : "s"}
              </button>
            ) : null}
          </div>
        )}
      </section>

      {importPreviewOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="purchase-import-title"
            className="w-full rounded-t-[28px] bg-bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-[28px] sm:p-6"
          >
            <h2 id="purchase-import-title" className="text-xl font-semibold text-text-primary">
              Import existing purchases?
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              This will add {purchaseImport.additions.length} new Buy entr{purchaseImport.additions.length === 1 ? "y" : "ies"}
              {purchaseImport.alreadyImported
                ? ` and skip ${purchaseImport.alreadyImported} already imported.`
                : "."}
            </p>
            <div className="mt-4 rounded-2xl bg-bg-elevated p-4 text-sm text-text-secondary">
              Your holdings and quantities will not change. Running this import again is safe.
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setImportPreviewOpen(false)}
                className="e-button e-button-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!purchaseImport.additions.length}
                onClick={() => {
                  const count = purchaseImport.additions.length;
                  importTransactions(purchaseImport.additions);
                  setImportPreviewOpen(false);
                  setImportMessage(
                    count
                      ? `Imported ${count} purchase${count === 1 ? "" : "s"} into Activity.`
                      : "All existing purchases are already imported."
                  );
                }}
                className="e-button e-button-primary"
              >
                {purchaseImport.additions.length
                  ? `Import ${purchaseImport.additions.length}`
                  : "Already imported"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modalOpen ? (
        <TransactionModal
          transaction={editing}
          holdings={holdings}
          accountOptions={accountOptions}
          holdingsConnected
          onSave={handleSaveTransaction}
          onClose={closeModal}
        />
      ) : null}
    </div>
  );
}
