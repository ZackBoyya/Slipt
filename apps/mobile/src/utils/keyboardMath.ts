/**
 * Computes the extra bottom padding needed to lift a modal or screen above the
 * soft keyboard without double-lifting when the OS already resized the window.
 */
export function computeEffectiveKeyboardInset(
  rawKeyboardHeight: number,
  baselineHeight: number,
  currentHeight: number
): number {
  if (!Number.isFinite(rawKeyboardHeight) || rawKeyboardHeight <= 0) {
    return 0;
  }
  const windowShrink =
    baselineHeight > 0 && currentHeight > 0
      ? Math.max(0, baselineHeight - currentHeight)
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
