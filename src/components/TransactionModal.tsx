"use client";

import { useEffect, useMemo, useState } from "react";
import { CURRENCY_OPTIONS, PLATFORM_OPTIONS, type Currency, type Holding } from "@/lib/constants";
import {
  TRANSACTION_TYPES,
  TRANSACTION_TYPE_LABELS,
  transactionFromHolding,
  validateTransaction,
  type PortfolioTransaction,
  type TransactionType,
} from "@/lib/transactions";

interface TransactionModalProps {
  transaction: PortfolioTransaction | null;
  holdings: Holding[];
  accountOptions?: string[];
  holdingsConnected?: boolean;
  onSave: (transaction: PortfolioTransaction) => string | null | undefined;
  onClose: () => void;
}

function todayDateKey() {
  return new Date().toISOString().slice(0, 10);
}

function emptyTransaction(): PortfolioTransaction {
  return {
    id: "",
    type: "buy",
    date: todayDateKey(),
    platform: "",
    assetName: "",
    ticker: "",
    currency: "AED",
    quantity: undefined,
    price: undefined,
    amount: undefined,
    fees: undefined,
    notes: "",
  };
}

function parseOptionalNumber(value: string) {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const CUSTOM_ACCOUNT_VALUE = "__custom_account__";

function uniqueAccountOptions(options: string[]) {
  const seen = new Set<string>();
  return options.filter((option) => {
    const normalized = option.trim();
    const key = normalized.toLocaleLowerCase();
    if (!normalized || normalized === "Custom" || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((option) => option.trim());
}

export default function TransactionModal({
  transaction,
  holdings,
  accountOptions = [],
  holdingsConnected = false,
  onSave,
  onClose,
}: TransactionModalProps) {
  const knownAccountOptions = useMemo(
    () => uniqueAccountOptions([...PLATFORM_OPTIONS, ...accountOptions]),
    [accountOptions]
  );
  const initialPlatform = transaction?.platform.trim() || "";
  const initialPlatformIsCustom = Boolean(
    initialPlatform && !knownAccountOptions.includes(initialPlatform)
  );
  const [form, setForm] = useState<PortfolioTransaction>(() => transaction || emptyTransaction());
  const [customAccountMode, setCustomAccountMode] = useState(initialPlatformIsCustom);
  const [customAccountName, setCustomAccountName] = useState(
    initialPlatformIsCustom ? initialPlatform : ""
  );
  const [error, setError] = useState<string | null>(null);
  const isAssetTransaction = ["buy", "sell", "dividend", "split"].includes(form.type);
  const isTrade = form.type === "buy" || form.type === "sell";
  const isCashAmount = ["dividend", "deposit", "withdrawal", "fee"].includes(form.type);
  const requiresLinkedHolding = holdingsConnected && ["buy", "sell", "split"].includes(form.type);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function update(patch: Partial<PortfolioTransaction>) {
    setForm((current) => ({ ...current, ...patch }));
    setError(null);
  }

  function selectHolding(holdingId: string) {
    const holding = holdings.find((item) => item.id === holdingId);
    if (!holding) {
      update({ holdingId: undefined, assetName: "", ticker: "" });
      return;
    }
    setForm((current) => transactionFromHolding(current, holding));
    const usesCustomAccount = !knownAccountOptions.includes(holding.platform);
    setCustomAccountMode(usesCustomAccount);
    if (usesCustomAccount) setCustomAccountName(holding.platform);
    setError(null);
  }

  function selectAccount(value: string) {
    if (value === CUSTOM_ACCOUNT_VALUE) {
      setCustomAccountMode(true);
      update({ platform: customAccountName });
      return;
    }
    setCustomAccountMode(false);
    update({ platform: value });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const validationError = validateTransaction(form);
    if (validationError) {
      setError(validationError);
      return;
    }
    const saveError = onSave(form);
    if (saveError) {
      setError(saveError);
      return;
    }
  }

  return (
    <div className="e-form-overlay" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-form-title"
        className="e-form-sheet max-w-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="e-form-bar">
            <button type="button" onClick={onClose} className="app-press justify-self-start text-[17px] text-accent">
              Cancel
            </button>
            <h2 id="transaction-form-title" className="text-[17px] font-semibold text-text-primary">
              {transaction ? "Edit transaction" : "Add transaction"}
            </h2>
            <button type="submit" className="app-press justify-self-end text-[17px] font-semibold text-accent">
              Save
            </button>
          </div>
          {holdingsConnected ? null : (
            <p className="text-[14px] leading-5 text-text-secondary">
              This records activity without changing your holdings yet.
            </p>
          )}

          {error ? (
            <div className="rounded-2xl bg-accent-loss-bg px-4 py-3 text-sm text-accent-loss">
              {error}
            </div>
          ) : null}

          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <Field label="Type">
              <select
                value={form.type}
                onChange={(event) => update({ type: event.target.value as TransactionType })}
                className={inputClass}
              >
                {TRANSACTION_TYPES.map((type) => (
                  <option key={type} value={type}>{TRANSACTION_TYPE_LABELS[type]}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input
                type="date"
                value={form.date}
                onChange={(event) => update({ date: event.target.value })}
                className={inputClass}
                required
              />
            </Field>

            {isAssetTransaction ? (
              <Field label="Linked holding">
                <select
                  value={form.holdingId || ""}
                  onChange={(event) => selectHolding(event.target.value)}
                  className={inputClass}
                >
                  <option value="" disabled={requiresLinkedHolding}>
                    {requiresLinkedHolding ? "Choose a holding" : "Manual asset"}
                  </option>
                  {holdings.map((holding) => (
                    <option key={holding.id} value={holding.id}>
                      {holding.assetName}{holding.ticker ? ` (${holding.ticker})` : ""}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}

            <Field label="Platform / account">
              <select
                value={customAccountMode ? CUSTOM_ACCOUNT_VALUE : form.platform}
                onChange={(event) => selectAccount(event.target.value)}
                className={inputClass}
                required
              >
                <option value="" disabled>Choose platform / account</option>
                {knownAccountOptions.map((account) => (
                  <option key={account} value={account}>{account}</option>
                ))}
                <option value={CUSTOM_ACCOUNT_VALUE}>Custom / new account</option>
              </select>
            </Field>

            {customAccountMode ? (
              <Field label="Account name">
                <input
                  value={customAccountName}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCustomAccountName(value);
                    update({ platform: value });
                  }}
                  className={inputClass}
                  placeholder="e.g. Sarwa, eToro, bank account"
                  required
                  autoFocus
                />
              </Field>
            ) : null}

            {isAssetTransaction && !form.holdingId ? (
              <>
                <Field label="Asset name">
                  <input
                    value={form.assetName}
                    onChange={(event) => update({ assetName: event.target.value })}
                    className={inputClass}
                    placeholder="Apple"
                  />
                </Field>
                <Field label="Ticker">
                  <input
                    value={form.ticker}
                    onChange={(event) => update({ ticker: event.target.value })}
                    className={inputClass}
                    placeholder="AAPL"
                  />
                </Field>
              </>
            ) : null}

            <Field label={form.type === "fx" ? "From currency" : "Currency"}>
              <select
                value={form.currency}
                onChange={(event) => update({ currency: event.target.value as Currency })}
                className={inputClass}
              >
                {CURRENCY_OPTIONS.map((currency) => <option key={currency}>{currency}</option>)}
              </select>
            </Field>

            {isTrade ? (
              <>
                <NumberField
                  label="Quantity"
                  value={form.quantity}
                  onChange={(quantity) => update({ quantity })}
                />
                <NumberField
                  label="Unit price"
                  value={form.price}
                  onChange={(price) => update({ price })}
                />
                <NumberField
                  label="Fees"
                  value={form.fees}
                  onChange={(fees) => update({ fees })}
                />
              </>
            ) : null}

            {isCashAmount || form.type === "fx" ? (
              <NumberField
                label={form.type === "fx" ? "Amount exchanged" : "Amount"}
                value={form.amount}
                onChange={(amount) => update({ amount })}
              />
            ) : null}

            {form.type === "split" ? (
              <NumberField
                label="New shares per old share"
                value={form.splitRatio}
                onChange={(splitRatio) => update({ splitRatio })}
                placeholder="e.g. 4 for a 4-for-1 split"
              />
            ) : null}

            {form.type === "fx" ? (
              <>
                <Field label="To currency">
                  <select
                    value={form.targetCurrency || ""}
                    onChange={(event) => update({ targetCurrency: event.target.value as Currency })}
                    className={inputClass}
                  >
                    <option value="">Choose currency</option>
                    {CURRENCY_OPTIONS.map((currency) => <option key={currency}>{currency}</option>)}
                  </select>
                </Field>
                <NumberField
                  label="Amount received"
                  value={form.targetAmount}
                  onChange={(targetAmount) => update({ targetAmount })}
                />
              </>
            ) : null}
          </div>

          <Field label="Notes">
            <textarea
              value={form.notes}
              onChange={(event) => update({ notes: event.target.value })}
              className={`${inputClass} min-h-24 resize-y`}
              placeholder="Optional reference or context"
            />
          </Field>

          <button type="submit" className="e-button e-button-primary w-full sm:hidden">
            Save transaction
          </button>
        </form>
      </div>
    </div>
  );
}

const inputClass = "e-field";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="e-label">{label}</span>
      {children}
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value?: number;
  onChange: (value: number | undefined) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label}>
      <input
        type="number"
        min="0"
        step="any"
        inputMode="decimal"
        value={value ?? ""}
        onChange={(event) => onChange(parseOptionalNumber(event.target.value))}
        className={inputClass}
        placeholder={placeholder}
      />
    </Field>
  );
}
