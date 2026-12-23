import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  centsToMyrInput,
  formatMyrFromCents,
  parseMyrInputToCents,
} from "./currency";

describe("MYR integer-cent currency helpers", () => {
  it("formats positive, zero, large, and negative cents accurately", () => {
    assert.equal(formatMyrFromCents(0), "RM 0.00");
    assert.equal(formatMyrFromCents(5), "RM 0.05");
    assert.equal(formatMyrFromCents(1250), "RM 12.50");
    assert.equal(formatMyrFromCents(1234567), "RM 12,345.67");
    assert.equal(formatMyrFromCents(-499), "-RM 4.99");
  });

  it("formats non-MYR currency codes cleanly", () => {
    assert.equal(formatMyrFromCents(1000, "SGD"), "SGD 10.00");
  });

  it("parses exact decimal strings without floating-point rounding bugs", () => {
    assert.equal(parseMyrInputToCents("19.99"), 1999);
    assert.equal(parseMyrInputToCents("0.05"), 5);
    assert.equal(parseMyrInputToCents("10"), 1000);
    assert.equal(parseMyrInputToCents("10.5"), 1050);
    assert.equal(parseMyrInputToCents("1,250.75"), 125075);
    assert.equal(parseMyrInputToCents(" 42.10 "), 4210);
  });

  it("rejects zero, negative, malformed, and >2-decimal inputs", () => {
    assert.equal(parseMyrInputToCents(""), null);
    assert.equal(parseMyrInputToCents("0"), null);
    assert.equal(parseMyrInputToCents("0.00"), null);
    assert.equal(parseMyrInputToCents("-5.00"), null);
    assert.equal(parseMyrInputToCents("12.345"), null);
    assert.equal(parseMyrInputToCents("abc"), null);
  });

  it("round-trips cents to editable input strings", () => {
    assert.equal(centsToMyrInput(1999), "19.99");
    assert.equal(centsToMyrInput(5), "0.05");
    assert.equal(centsToMyrInput(0), "0.00");
  });
});
