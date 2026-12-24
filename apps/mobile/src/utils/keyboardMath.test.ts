import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeEffectiveKeyboardInset,
  computeSheetMaxHeight,
} from "./keyboardMath";

describe("keyboardMath", () => {
  it("lifts full keyboard height for edge-to-edge standalone APKs", () => {
    assert.equal(
      computeEffectiveKeyboardInset({
        rawKeyboardHeight: 330,
        keyboardScreenY: 527,
        containerHeight: 857,
        containerTopY: 0,
      }),
      330
    );
  });

  it("returns 0 inside Expo Go adjustResize even when autoFocus shrinks frame 1", () => {
    assert.equal(
      computeEffectiveKeyboardInset({
        rawKeyboardHeight: 330,
        keyboardScreenY: 527,
        containerHeight: 527,
        containerTopY: 0,
        baselineHeight: 527,
      }),
      0
    );
  });

  it("accounts for non-translucent containers starting below the status bar", () => {
    assert.equal(
      computeEffectiveKeyboardInset({
        rawKeyboardHeight: 330,
        keyboardScreenY: 527,
        containerHeight: 495,
        containerTopY: 32,
      }),
      0
    );
  });

  it("uses screenHeight fallback when keyboardScreenY is unavailable after frame-1 shrink", () => {
    assert.equal(
      computeEffectiveKeyboardInset({
        rawKeyboardHeight: 330,
        keyboardScreenY: 0,
        containerHeight: 527,
        baselineHeight: 527,
        screenHeight: 873,
      }),
      48
    );
  });

  it("returns 0 for zero or negative keyboard heights", () => {
    assert.equal(
      computeEffectiveKeyboardInset({
        rawKeyboardHeight: 0,
        keyboardScreenY: 857,
        containerHeight: 857,
      }),
      0
    );
    assert.equal(
      computeEffectiveKeyboardInset({
        rawKeyboardHeight: -10,
        keyboardScreenY: 857,
        containerHeight: 857,
      }),
      0
    );
  });

  it("clamps sheet maxHeight above 220 while respecting keyboard and top safe offset", () => {
    assert.equal(computeSheetMaxHeight(840, 320, 44), 476);
    assert.equal(computeSheetMaxHeight(500, 320, 44), 220);
  });
});
