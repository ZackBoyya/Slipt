/**
 * Integer-cent currency helpers for MYR.
 * Avoids floating-point arithmetic (never uses parseFloat for money).
 */

export function formatMyrFromCents(cents: number, currency = "MYR"): string {
  const safeCents = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const isNegative = safeCents < 0;
  const absCents = Math.abs(safeCents);
  const whole = Math.floor(absCents / 100);
  const frac = String(absCents % 100).padStart(2, "0");
  const wholeFormatted = whole
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const prefix = currency === "MYR" ? "RM" : currency;
  return `${isNegative ? "-" : ""}${prefix} ${wholeFormatted}.${frac}`;
}

export function centsToMyrInput(cents: number): string {
  const safeCents = Math.max(0, Math.trunc(cents));
  const whole = Math.floor(safeCents / 100);
  const frac = String(safeCents % 100).padStart(2, "0");
  return `${whole}.${frac}`;
}

/**
 * Parses a decimal MYR string (e.g. "12.50", "15", "0.05") strictly via
 * string manipulation into positive integer cents. Returns null if invalid
 * or non-positive.
 */
export function parseMyrInputToCents(raw: string): number | null {
  const normalized = raw.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [wholePart, fracPart = ""] = normalized.split(".");
  const paddedFrac = fracPart.padEnd(2, "0");
  const wholeInt = Number(wholePart);
  const fracInt = Number(paddedFrac);

  if (!Number.isSafeInteger(wholeInt) || !Number.isSafeInteger(fracInt)) {
    return null;
  }

  const totalCents = wholeInt * 100 + fracInt;
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
    return null;
  }

  return totalCents;
}

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return "—";
  }
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
