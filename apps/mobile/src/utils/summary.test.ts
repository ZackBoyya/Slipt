import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DebtItem } from "../api/client";
import { formatFriendSummaryText } from "./summary";

function makeItem(overrides: Partial<DebtItem>): DebtItem {
  return {
    id: "item-1",
    friend_id: "friend-1",
    friend_name: "Aiman",
    title: "Nasi Lemak",
    note: null,
    currency: "MYR",
    amount_cents: 1500,
    allocated_cents: 0,
    remaining_cents: 1500,
    status: "open",
    borrowed_at: "2026-12-20T04:00:00.000Z",
    settled_at: null,
    created_at: "2026-12-20T04:00:00.000Z",
    updated_at: "2026-12-20T04:00:00.000Z",
    receipts: [],
    ...overrides,
  };
}

describe("formatFriendSummaryText", () => {
  it("reports settled-up balance when no unsettled items remain", () => {
    const settled = makeItem({
      status: "settled",
      allocated_cents: 1500,
      remaining_cents: 0,
      settled_at: "2026-12-21T04:00:00.000Z",
    });
    const text = formatFriendSummaryText("Aiman", [settled], "MYR");
    assert.match(text, /Slipt Summary — Aiman/);
    assert.match(text, /All settled up! Current open balance: RM 0\.00/);
  });

  it("formats open and partial items and computes total remaining cents", () => {
    const openItem = makeItem({
      id: "1",
      title: "Teh Tarik",
      amount_cents: 500,
      remaining_cents: 500,
      status: "open",
    });
    const partialItem = makeItem({
      id: "2",
      title: "Dinner",
      amount_cents: 4000,
      allocated_cents: 1500,
      remaining_cents: 2500,
      status: "partial",
    });
    const settledItem = makeItem({
      id: "3",
      title: "Parking",
      amount_cents: 300,
      allocated_cents: 300,
      remaining_cents: 0,
      status: "settled",
    });

    const text = formatFriendSummaryText(
      "Aiman",
      [openItem, partialItem, settledItem],
      "MYR"
    );

    assert.match(text, /Teh Tarik — RM 5\.00/);
    assert.match(text, /Dinner — RM 40\.00 .* \[RM 25\.00 left\]/);
    assert.doesNotMatch(text, /Parking/);
    assert.match(text, /Total Remaining: RM 30\.00/);
  });
});
