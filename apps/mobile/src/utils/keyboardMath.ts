export interface KeyboardInsetInput {
  rawKeyboardHeight: number;
  keyboardScreenY?: number;
  containerHeight: number;
  containerTopY?: number;
  baselineHeight?: number;
  screenHeight?: number;
}

/**
 * Computes the extra bottom padding needed to lift a modal or screen above the
 * soft keyboard without double-lifting when the OS already resized the window
 * (e.g. Expo Go's legacy adjustResize host vs. edge-to-edge standalone APK).
 */
export function computeEffectiveKeyboardInset({
  rawKeyboardHeight,
  keyboardScreenY = 0,
  containerHeight,
  containerTopY = 0,
  baselineHeight = 0,
  screenHeight = 0,
}: KeyboardInsetInput): number {
  if (!Number.isFinite(rawKeyboardHeight) || rawKeyboardHeight <= 0) {
    return 0;
  }

  // Primary exact screen-coordinate overlap check:
  // Works identically for Android Edge-to-Edge APKs, Expo Go (adjustResize,
  // even when autoFocus shrinks the window on frame 1), and iOS.
  if (keyboardScreenY > 0 && containerHeight > 0) {
    const containerBottomY = Math.max(0, containerTopY) + containerHeight;
    const overlap = containerBottomY - keyboardScreenY;
    return Math.min(
      Math.round(rawKeyboardHeight),
      Math.max(0, Math.round(overlap))
    );
  }

  // Fallback when screenY is unavailable: compare against unshrunk baseline
  // (or physical screenHeight minus system-bar allowance when autoFocus shrank frame 1).
  const fallbackBaseline = Math.max(
    baselineHeight,
    screenHeight > 0 ? screenHeight - 64 : 0
  );
  const windowShrink =
    fallbackBaseline > 0 && containerHeight > 0
      ? Math.max(0, fallbackBaseline - containerHeight)
      : 0;
  return Math.max(0, Math.round(rawKeyboardHeight - windowShrink));
}

/**
 * Computes the maximum visible height for a bottom-sheet modal so its header
 * and scrollable content stay clear of both the status bar and soft keyboard.
 */
export function computeSheetMaxHeight(
  containerHeight: number,
  effectiveKeyboardInset: number,
  topSafeOffset: number
): number {
  return Math.max(
    220,
    Math.round(containerHeight - effectiveKeyboardInset - topSafeOffset)
  );
}
