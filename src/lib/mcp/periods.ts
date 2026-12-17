export interface ReviewPeriod {
  label: string;
  startDate: string;
  endDate: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: string) {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function monthsPeriod(label: string, year: number, firstMonth: number, monthCount: number): ReviewPeriod {
  const toKey = (date: Date) => date.toISOString().slice(0, 10);
  return {
    label,
    startDate: toKey(new Date(Date.UTC(year, firstMonth - 1, 1))),
    endDate: toKey(new Date(Date.UTC(year, firstMonth - 1 + monthCount, 0))),
  };
}

/** Accepts `2026-11`, `2026-Q4`, `2026`, or `2026-11-03..2026-11-20`. */
export function parseReviewPeriod(value: string): ReviewPeriod | null {
  const text = value.trim().toUpperCase();

  const month = text.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (month) return monthsPeriod(text, Number(month[1]), Number(month[2]), 1);

  const quarter = text.match(/^(\d{4})-Q([1-4])$/);
  if (quarter) return monthsPeriod(text, Number(quarter[1]), Number(quarter[2]) * 3 - 2, 3);

  if (/^\d{4}$/.test(text)) return monthsPeriod(text, Number(text), 1, 12);

  const [startDate, endDate, ...rest] = text.split("..");
  if (!rest.length && endDate && isDateKey(startDate) && isDateKey(endDate) && startDate <= endDate) {
    return { label: text, startDate, endDate };
  }
  return null;
}
