"use client";

import { useEffect, useMemo, useState } from "react";
import { ALLOCATION_CLASS_OPTIONS, ASSET_CLASS_OPTIONS, CURRENCY_OPTIONS, GEOGRAPHY_OPTIONS, PLATFORM_OPTIONS, RISK_OPTIONS, type Currency, type Holding } from "@/lib/constants";
import { computeHolding, formatMoney, toNumber } from "@/lib/utils";
import { useDisplayCurrency } from "@/components/dashboard/DisplayCurrencyProvider";

interface Props {
  holding: Holding | null;
  inrToAedRate: number;
  activityManaged?: boolean;
  onSave: (holding: Holding) => void;
  onClose: () => void;
}

const emptyForm: Holding = {
  id: "",
  platform: "Groww",
  assetName: "",
  ticker: "",
  assetClass: "Stocks",
  allocationClass: "Stocks",
  sector: "",
  geography: "India",
  risk: "Medium",
  quantity: 0,
  avgBuyPrice: 0,
  currentPrice: 0,
  currency: "INR",
  notes: "",
  priceSource: "manual",
};

export default function HoldingModal({
  holding,
  inrToAedRate,
  activityManaged = false,
  onSave,
  onClose,
}: Props) {
  const { displayCurrency, convertAed } = useDisplayCurrency();
  const [form, setForm] = useState<Holding>(() => {
    if (holding) {
      if (!holding.purchases && holding.quantity > 0) {
        return {
          ...holding,
          purchases: [{ quantity: holding.quantity, price: holding.avgBuyPrice, date: new Date().toISOString().split("T")[0] }],
        };
      }
      return { ...holding, purchases: holding.purchases || [] };
    }
    return { ...emptyForm, purchases: [] };
  });
  const [expandedPurchaseIndex, setExpandedPurchaseIndex] = useState<number | null>(0);
  const [showAllocationGroup, setShowAllocationGroup] = useState(
    () => Boolean(holding?.allocationClass && holding.allocationClass !== holding.assetClass)
  );
  const [customPlatformName, setCustomPlatformName] = useState(() => {
    const initialPlatform = holding?.platform.trim() || "";
    return initialPlatform && !PLATFORM_OPTIONS.includes(initialPlatform as (typeof PLATFORM_OPTIONS)[number])
      ? initialPlatform
      : "";
  });
  const preview = useMemo(() => computeHolding(form, inrToAedRate), [form, inrToAedRate]);

  const showsTickerField = form.assetClass !== "Mutual Funds" && form.assetClass !== "Cash";
  const showsSchemeCodeField = form.assetClass === "Mutual Funds";
  const selectedPlatform = PLATFORM_OPTIONS.includes(form.platform as (typeof PLATFORM_OPTIONS)[number])
    ? form.platform
    : "Custom";
  const usesCustomPlatform = selectedPlatform === "Custom";

  useEffect(() => {
    const { body } = document;
    const previousOverflow = body.style.overflow;
    const previousPosition = body.style.position;
    const previousTop = body.style.top;
    const previousWidth = body.style.width;
    const scrollY = window.scrollY;

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";

    return () => {
      body.style.overflow = previousOverflow;
      body.style.position = previousPosition;
      body.style.top = previousTop;
      body.style.width = previousWidth;
      window.scrollTo(0, scrollY);
    };
  }, []);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.assetName.trim()) return;
    const platform = usesCustomPlatform ? customPlatformName.trim() : form.platform.trim();
    if (!platform) return;
    onSave({
      ...form,
      platform,
      ...(activityManaged && holding
        ? {
            quantity: holding.quantity,
            avgBuyPrice: holding.avgBuyPrice,
            purchases: holding.purchases,
            currency: holding.currency,
          }
        : {}),
    });
  };

  const update = (patch: Partial<Holding>) => setForm((current) => ({ ...current, ...patch }));

  const updatePurchases = (newPurchases: NonNullable<Holding["purchases"]>) => {
    let newQty = 0;
    let totalInvested = 0;
    for (const p of newPurchases) {
      const q = toNumber(p.quantity) || 0;
      const pr = toNumber(p.price) || 0;
      newQty += q;
      totalInvested += q * pr;
    }
    const newAvgPrice = newQty > 0 ? totalInvested / newQty : 0;
    update({ purchases: newPurchases, quantity: newQty, avgBuyPrice: newAvgPrice });
  };

  return (
    <div className="e-form-overlay" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="holding-form-title"
        className="e-form-sheet max-w-4xl"
        onClick={(event) => event.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="e-form-bar">
            <button type="button" onClick={() => { onClose(); }} className="app-press justify-self-start text-[17px] text-accent">
              Cancel
            </button>
            <h2 id="holding-form-title" className="text-[17px] font-semibold text-text-primary">{holding ? "Edit holding" : "Add holding"}</h2>
            <button type="submit" className="app-press justify-self-end text-[17px] font-semibold text-accent">
              {holding ? "Save" : "Add"}
            </button>
          </div>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <p className="text-[14px] leading-5 text-text-secondary">
                {activityManaged
                  ? "Quantity, average cost, and purchase history are controlled by Activity."
                  : "Portfolio values are normalised to AED. USD uses the AED peg and INR uses the global INR to AED rate from the top of the page."}
              </p>
            </div>

            <div className="grid gap-2 rounded-2xl bg-bg-secondary p-4 dark:bg-bg-elevated xl:min-w-[300px]">
              <PreviewRow label="Invested" value={formatMoney(preview.investedAmount, form.currency || "AED")} />
              <PreviewRow label="Current Value" value={formatMoney(preview.currentValue, form.currency || "AED")} />
              <PreviewRow label="AED Rate Used" value={preview.rateToAed.toFixed(4)} />
              <PreviewRow label={`Current Value in ${displayCurrency}`} value={formatMoney(convertAed(preview.currentValueAed), displayCurrency)} />
              <PreviewRow label="Local Return" value={`${formatMoney(preview.gainLoss, form.currency || "AED")} (${preview.localGainLossPct.toFixed(2)}%)`} />
              <PreviewRow label={`Investor Return (${displayCurrency})`} value={`${formatMoney(convertAed(preview.gainLossAed), displayCurrency)} (${preview.gainLossPct.toFixed(2)}%)`} />
            </div>
          </div>

          <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
            <FormSelect
              label="Platform"
              value={selectedPlatform}
              options={PLATFORM_OPTIONS}
              onChange={(value) => update({ platform: value === "Custom" ? customPlatformName : value })}
            />
            {usesCustomPlatform ? (
              <FormInput
                label="Custom Platform Name"
                value={customPlatformName}
                onChange={(value) => {
                  setCustomPlatformName(value);
                  update({ platform: value });
                }}
                placeholder="e.g. Sarwa, eToro"
                required
              />
            ) : null}
            <FormInput label="Asset Name" value={form.assetName} onChange={(value) => update({ assetName: value })} placeholder="Apple, Bitcoin, Nifty ETF" required />
            {showsTickerField ? (
              <FormInput label="Ticker" value={form.ticker} onChange={(value) => update({ ticker: value })} placeholder="AAPL, BTC" />
            ) : null}
            <FormSelect
              label="Instrument Type"
              value={form.assetClass}
              options={ASSET_CLASS_OPTIONS}
              onChange={(value) =>
                setForm((current) => {
                  const nextAssetClass = value as Holding["assetClass"];
                  const shouldSyncAllocationClass = !current.allocationClass || current.allocationClass === current.assetClass;
                  const nextShowsTickerField = nextAssetClass !== "Mutual Funds" && nextAssetClass !== "Cash";
                  const nextShowsSchemeCodeField = nextAssetClass === "Mutual Funds";

                  return {
                    ...current,
                    assetClass: nextAssetClass,
                    allocationClass: shouldSyncAllocationClass ? nextAssetClass : current.allocationClass,
                    ticker: nextShowsTickerField ? current.ticker : "",
                    schemeCode: nextShowsSchemeCodeField ? current.schemeCode : undefined,
                  };
                })
              }
            />
            <div className="text-sm">
              {!showAllocationGroup ? (
                <button
                  type="button"
                  onClick={() => setShowAllocationGroup(true)}
                  className="mt-1 text-sm font-medium text-text-secondary underline-offset-2 transition hover:text-text-primary hover:underline"
                >
                  Customize allocation group
                </button>
              ) : (
                <FormSelect
                  label="Allocation Group"
                  value={form.allocationClass || form.assetClass}
                  options={ALLOCATION_CLASS_OPTIONS}
                  onChange={(value) => update({ allocationClass: value as Holding["allocationClass"] })}
                />
              )}
            </div>
            <FormInput label="Sector / Theme" value={form.sector} onChange={(value) => update({ sector: value })} placeholder="Technology, Banking" />
            <FormSelect label="Geography" value={form.geography} options={GEOGRAPHY_OPTIONS} onChange={(value) => update({ geography: value as Holding["geography"] })} />
            <FormSelect label="Risk" value={form.risk} options={RISK_OPTIONS} onChange={(value) => update({ risk: value as Holding["risk"] })} />
            <FormNumber label="Current price" value={form.currentPrice} onChange={(value) => update({ currentPrice: value })} />
            <FormSelect
              label="Currency"
              value={form.currency}
              options={CURRENCY_OPTIONS}
              onChange={(value) => update({ currency: value as Currency })}
              disabled={activityManaged}
            />
            {showsSchemeCodeField ? (
              <FormInput label="Scheme Code" value={form.schemeCode || ""} onChange={(value) => update({ schemeCode: value })} placeholder="AMFI code" />
            ) : null}
          </div>

          <label className="block">
            <span className="e-label">Notes</span>
            <textarea className="e-field" rows={3} value={form.notes} onChange={(event) => update({ notes: event.target.value })} placeholder="Optional notes" />
          </label>

          {/* Purchase History Editor */}
          {activityManaged ? (
            <div className="rounded-2xl bg-accent-violet-bg p-4 sm:p-5">
              <h3 className="text-[15px] font-semibold text-text-primary">Position managed by Activity</h3>
              <p className="mt-1 text-sm leading-6 text-text-secondary">
                Add, edit, or delete buys, sells, and splits in Activity. Holdings will update automatically.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-bg-card px-3 py-2 text-center">
                  <div className="text-xs text-accent">Current quantity</div>
                  <div className="font-semibold text-text-primary">
                    {form.quantity < 1 ? form.quantity.toFixed(7) : form.quantity.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl bg-bg-card px-3 py-2 text-center">
                  <div className="text-xs text-accent">Average cost</div>
                  <div className="font-semibold text-text-primary">{formatMoney(form.avgBuyPrice, form.currency)}</div>
                </div>
              </div>
            </div>
          ) : (
          <div className="rounded-2xl bg-bg-secondary p-4 dark:bg-bg-elevated sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-text-primary">Purchase history</h3>
              <button
                type="button"
                onClick={() => {
                  updatePurchases([...(form.purchases || []), {
                    quantity: 0,
                    price: 0,
                    date: new Date().toISOString().split("T")[0],
                    ...(form.currency === "INR" ? { fxRate: Number(inrToAedRate.toFixed(4)) } : {}),
                  }]);
                  setExpandedPurchaseIndex((form.purchases || []).length);
                }}
                className="app-press text-[15px] font-medium text-accent"
              >
                Add purchase
              </button>
            </div>

            <div className="space-y-3 sm:hidden">
              {(form.purchases || []).map((purchase, index) => {
                const quantity = toNumber(purchase.quantity);
                const price = toNumber(purchase.price);
                const invested = quantity * price;

                return (
                  <div key={index} className="rounded-2xl bg-bg-card p-3">
                    <button
                      type="button"
                      onClick={() => setExpandedPurchaseIndex((current) => (current === index ? null : index))}
                      className="flex w-full items-center justify-between gap-3 text-left"
                      aria-expanded={expandedPurchaseIndex === index}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-text-secondary">
                          Purchase {index + 1}
                        </div>
                        <div className="mt-1 text-sm font-medium text-text-primary">{purchase.date || "No date"}</div>
                        <div className="mt-1 text-xs text-text-secondary">
                          Qty {quantity < 1 ? quantity.toFixed(7) : quantity.toLocaleString()} • {formatMoney(price, form.currency)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <div className="text-xs uppercase tracking-[0.12em] text-text-secondary">Invested</div>
                          <div className="mt-1 text-sm font-semibold text-text-primary">{formatMoney(invested, form.currency)}</div>
                        </div>
                        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border-default bg-bg-card text-text-secondary">
                          <svg className={`h-4 w-4 transition-transform ${expandedPurchaseIndex === index ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                          </svg>
                        </span>
                      </div>
                    </button>

                    {expandedPurchaseIndex === index ? (
                      <div className="mt-4 grid gap-3 border-t border-border-default pt-4">
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              const newPurchases = [...(form.purchases || [])];
                              newPurchases.splice(index, 1);
                              updatePurchases(newPurchases);
                              setExpandedPurchaseIndex((current) => {
                                if (current === index) return null;
                                if (current !== null && current > index) return current - 1;
                                return current;
                              });
                            }}
                            className="inline-flex h-8 items-center justify-center rounded-full border border-border-default bg-bg-card px-3 text-xs font-medium text-text-secondary hover:text-accent-loss"
                            title="Remove purchase"
                            aria-label={`Remove purchase ${index + 1}`}
                          >
                            Remove
                          </button>
                        </div>

                        <label className="block">
                          <span className="e-label">Date</span>
                          <input
                            type="date"
                            className="e-field"
                            value={purchase.date}
                            onChange={(e) => {
                              const newPurchases = [...(form.purchases || [])];
                              newPurchases[index] = { ...purchase, date: e.target.value };
                              updatePurchases(newPurchases);
                            }}
                            required
                          />
                        </label>

                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="e-label">Qty</span>
                            <input
                              type="number"
                              step="any"
                              className="e-field"
                              placeholder="Qty"
                              value={purchase.quantity || ""}
                              onChange={(e) => {
                                const newPurchases = [...(form.purchases || [])];
                                newPurchases[index] = { ...purchase, quantity: toNumber(e.target.value) };
                                updatePurchases(newPurchases);
                              }}
                              required
                            />
                          </label>

                          <label className="block">
                            <span className="e-label">Price</span>
                            <input
                              type="number"
                              step="any"
                              className="e-field"
                              placeholder="Price"
                              value={purchase.price || ""}
                              onChange={(e) => {
                                const newPurchases = [...(form.purchases || [])];
                                newPurchases[index] = { ...purchase, price: toNumber(e.target.value) };
                                updatePurchases(newPurchases);
                              }}
                              required
                            />
                          </label>
                        </div>

                        {form.currency === "INR" ? (
                          <label className="block">
                            <span className="e-label">FX Rate</span>
                            <input
                              type="number"
                              step="any"
                              className="e-field"
                              placeholder="FX Rate"
                              value={purchase.fxRate || ""}
                              onChange={(e) => {
                                const newPurchases = [...(form.purchases || [])];
                                newPurchases[index] = { ...purchase, fxRate: toNumber(e.target.value) };
                                updatePurchases(newPurchases);
                              }}
                              title="INR to AED rate at time of purchase"
                            />
                          </label>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {(!form.purchases || form.purchases.length === 0) && (
                <p className="rounded-xl border border-dashed border-border-default px-4 py-6 text-center text-xs text-text-secondary">
                  No purchases recorded. Tap `Add purchase` to start tracking.
                </p>
              )}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="min-w-full border-collapse overflow-hidden rounded-xl bg-bg-card text-sm">
                <thead>
                  <tr className="bg-bg-secondary text-xs uppercase tracking-wider text-text-secondary">
                    <th className="border-b border-border-default px-3 py-2 text-left">Date</th>
                    <th className="border-b border-border-default px-3 py-2 text-left">Qty</th>
                    <th className="border-b border-border-default px-3 py-2 text-left">Price</th>
                    {form.currency === "INR" && <th className="border-b border-border-default px-3 py-2 text-left">FX Rate</th>}
                    <th className="border-b border-border-default px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {(form.purchases || []).map((purchase, index) => (
                    <tr key={index} className="bg-bg-card">
                      <td className="border-b border-border-default px-3 py-2">
                        <input
                          type="date"
                          className="e-field min-h-9 py-1.5"
                          value={purchase.date}
                          onChange={(e) => {
                            const newPurchases = [...(form.purchases || [])];
                            newPurchases[index] = { ...purchase, date: e.target.value };
                            updatePurchases(newPurchases);
                          }}
                          required
                        />
                      </td>
                      <td className="border-b border-border-default px-3 py-2">
                        <input
                          type="number"
                          step="any"
                          className="e-field min-h-9 py-1.5"
                          placeholder="Qty"
                          value={purchase.quantity || ""}
                          onChange={(e) => {
                            const newPurchases = [...(form.purchases || [])];
                            newPurchases[index] = { ...purchase, quantity: toNumber(e.target.value) };
                            updatePurchases(newPurchases);
                          }}
                          required
                        />
                      </td>
                      <td className="border-b border-border-default px-3 py-2">
                        <input
                          type="number"
                          step="any"
                          className="e-field min-h-9 py-1.5"
                          placeholder="Price"
                          value={purchase.price || ""}
                          onChange={(e) => {
                            const newPurchases = [...(form.purchases || [])];
                            newPurchases[index] = { ...purchase, price: toNumber(e.target.value) };
                            updatePurchases(newPurchases);
                          }}
                          required
                        />
                      </td>
                      {form.currency === "INR" && (
                        <td className="border-b border-border-default px-3 py-2">
                          <input
                            type="number"
                            step="any"
                            className="e-field min-h-9 py-1.5"
                            placeholder="FX Rate"
                            value={purchase.fxRate || ""}
                            onChange={(e) => {
                              const newPurchases = [...(form.purchases || [])];
                              newPurchases[index] = { ...purchase, fxRate: toNumber(e.target.value) };
                              updatePurchases(newPurchases);
                            }}
                            title="INR to AED rate at time of purchase"
                          />
                        </td>
                      )}
                      <td className="border-b border-border-default px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const newPurchases = [...(form.purchases || [])];
                            newPurchases.splice(index, 1);
                            updatePurchases(newPurchases);
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-muted hover:bg-bg-elevated hover:text-accent-loss"
                          title="Remove purchase"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!form.purchases || form.purchases.length === 0) && (
                <p className="mt-3 text-xs text-text-secondary text-center">No purchases recorded. Click &apos;Add purchase&apos; to start tracking.</p>
              )}
            </div>
            
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border-subtle pt-4 text-sm">
              <div className="rounded-xl bg-bg-card px-3 py-2 text-center">
                <div className="text-xs text-text-secondary">Total quantity</div>
                <div className="font-semibold text-text-primary">{form.quantity < 1 ? form.quantity.toFixed(7) : form.quantity.toLocaleString()}</div>
              </div>
              <div className="rounded-xl bg-bg-card px-3 py-2 text-center">
                <div className="text-xs text-text-secondary">Average price</div>
                <div className="font-semibold text-text-primary">{formatMoney(form.avgBuyPrice, form.currency)}</div>
              </div>
            </div>
          </div>
          )}

          <button type="submit" className="e-button e-button-primary w-full sm:hidden">
            {holding ? "Save holding" : "Add holding"}
          </button>
        </form>
      </div>
    </div>
  );
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-text-secondary">{label}</span>
      <span className="font-medium text-text-primary">{value}</span>
    </div>
  );
}

function FormInput({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="e-label">{label}</span>
      <input className="e-field" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} required={required} />
    </label>
  );
}

function FormSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="e-label">{label}</span>
      <select
        className="e-field disabled:cursor-not-allowed"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}

function FormNumber({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="e-label">{label}</span>
      <input type="number" step="any" inputMode="decimal" className="e-field" value={value || ""} onChange={(event) => onChange(toNumber(event.target.value))} placeholder="0" />
    </label>
  );
}
