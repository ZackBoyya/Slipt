import type { DebtItem } from "../api/client";
import { formatMyrFromCents, formatShortDate } from "./currency";

export function formatFriendSummaryText(
  friendName: string,
  items: DebtItem[],
  fallbackCurrency = "MYR"
): string {
  const unsettled = items.filter((item) => item.status !== "settled");
  const displayCurrency = unsettled[0]?.currency || fallbackCurrency;

  if (unsettled.length === 0) {
    return [
      `Slipt Summary — ${friendName}`,
      "",
      `All settled up! Current open balance: ${formatMyrFromCents(0, displayCurrency)}`,
    ].join("\n");
  }

  let totalRemainingCents = 0;
  const lines = unsettled.map((item) => {
    totalRemainingCents += item.remaining_cents;
    const base = `• ${item.title} — ${formatMyrFromCents(
      item.amount_cents,
      item.currency
    )} (${formatShortDate(item.borrowed_at)})`;
    if (item.status === "partial") {
      return `${base} [${formatMyrFromCents(
        item.remaining_cents,
        item.currency
      )} left]`;
    }
    return base;
  });

  return [
    `Slipt Summary — ${friendName}`,
    "",
    ...lines,
    "",
    `Total Remaining: ${formatMyrFromCents(
      totalRemainingCents,
      displayCurrency
    )}`,
  ].join("\n");
}
