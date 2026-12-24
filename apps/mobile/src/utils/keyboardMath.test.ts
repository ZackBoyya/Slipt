import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeEffectiveKeyboardInset,
  computeSheetMaxHeight,
} from "./keyboardMath";

describe("keyboardMath", () => {
  it("returns full keyboard height for edge-to-edge modals that do not shrink", () => {
    assert.equal(computeEffectiveKeyboardInset(320, 840, 840), 320);
  });

  it("returns 0 when the window already shrank by the keyboard height (adjustResize)", () => {
    assert.equal(computeEffectiveKeyboardInset(320, 840, 520), 0);
  });

  it("subtracts partial window/system-bar shrink accurately", () => {
    assert.equal(computeEffectiveKeyboardInset(320, 840, 816), 296);
  });

  it("returns 0 for zero or negative keyboard heights", () => {
    assert.equal(computeEffectiveKeyboardInset(0, 840, 840), 0);
    assert.equal(computeEffectiveKeyboardInset(-10, 840, 840), 0);
  });

  it("clamps sheet maxHeight above 220 while respecting keyboard and top safe offset", () => {
    assert.equal(computeSheetMaxHeight(840, 320, 44), 476);
    assert.equal(computeSheetMaxHeight(500, 320, 44), 220);
  });
});
