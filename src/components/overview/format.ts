const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const two = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const MASK = "••••";

/** 148320.4 → "148,320" (no currency; the card says which one). */
export function amount(value: number, visible = true) {
  return visible ? whole.format(Math.round(value)) : MASK;
}

/** Signed whole amount with a true minus sign: "+1,762", "−721". */
export function signedAmount(value: number, visible = true) {
  if (!visible) return MASK;
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${whole.format(Math.abs(rounded))}`;
}

export function signedPercent(value: number, digits = 2) {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(digits)}%`;
}

export function percent(value: number, digits = 1) {
  return `${value.toFixed(digits)}%`;
}

export function money2(value: number, visible = true) {
  return visible ? two.format(value) : MASK;
}

export function toneClass(value: number | null | undefined) {
  if (value == null || Math.round(value * 100) === 0) return "text-text-primary";
  return value > 0 ? "text-accent-gain" : "text-accent-loss";
}
