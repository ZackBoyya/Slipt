import { useEffect, useState } from "react";
import { Keyboard, KeyboardEvent, Platform } from "react-native";

export interface KeyboardInsetState {
  keyboardHeight: number;
  isKeyboardVisible: boolean;
}

export function useKeyboardInset(active = true): KeyboardInsetState {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!active) {
      setKeyboardHeight(0);
      return;
    }

    const syncFromMetrics = () => {
      const measured = Keyboard.metrics?.()?.height ?? 0;
      setKeyboardHeight(measured > 0 ? measured : 0);
    };

    const handleShow = (event: KeyboardEvent) => {
      const height = event.endCoordinates?.height ?? 0;
      setKeyboardHeight(height > 0 ? height : 0);
    };

    const handleHide = () => {
      setKeyboardHeight(0);
    };

    // Read current metrics immediately and briefly after mount/focus so
    // TextInput autoFocus inside animating Android Modals never misses an early IME event.
    syncFromMetrics();
    const timer120 = setTimeout(syncFromMetrics, 120);
    const timer320 = setTimeout(syncFromMetrics, 320);

    const subscriptions = [
      Keyboard.addListener("keyboardDidShow", handleShow),
      Keyboard.addListener("keyboardDidHide", handleHide),
    ];

    if (Platform.OS === "ios") {
      subscriptions.push(
        Keyboard.addListener("keyboardWillShow", handleShow),
        Keyboard.addListener("keyboardWillChangeFrame", handleShow),
        Keyboard.addListener("keyboardWillHide", handleHide)
      );
    }

    return () => {
      clearTimeout(timer120);
      clearTimeout(timer320);
      for (const sub of subscriptions) {
        sub.remove();
      }
    };
  }, [active]);

  const effectiveHeight = active ? keyboardHeight : 0;
  return {
    keyboardHeight: effectiveHeight,
    isKeyboardVisible: effectiveHeight > 0,
  };
}
