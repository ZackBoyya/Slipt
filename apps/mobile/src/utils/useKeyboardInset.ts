import { useEffect, useState } from "react";
import { Keyboard, KeyboardEvent, Platform } from "react-native";

export interface KeyboardInsetState {
  keyboardHeight: number;
  keyboardScreenY: number;
  isKeyboardVisible: boolean;
}

interface KeyboardGeometry {
  height: number;
  screenY: number;
}

const ZERO_GEOMETRY: KeyboardGeometry = { height: 0, screenY: 0 };

export function useKeyboardInset(active = true): KeyboardInsetState {
  const [geometry, setGeometry] = useState<KeyboardGeometry>(ZERO_GEOMETRY);

  useEffect(() => {
    if (!active) {
      setGeometry(ZERO_GEOMETRY);
      return;
    }

    const syncFromMetrics = () => {
      const metrics = Keyboard.metrics?.();
      const height = metrics?.height ?? 0;
      const screenY = metrics?.screenY ?? 0;
      setGeometry(height > 0 ? { height, screenY } : ZERO_GEOMETRY);
    };

    const handleShow = (event: KeyboardEvent) => {
      const height = event.endCoordinates?.height ?? 0;
      const screenY = event.endCoordinates?.screenY ?? 0;
      setGeometry(height > 0 ? { height, screenY } : ZERO_GEOMETRY);
    };

    const handleHide = () => {
      setGeometry(ZERO_GEOMETRY);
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

  const effectiveHeight = active ? geometry.height : 0;
  const effectiveScreenY = active ? geometry.screenY : 0;
  return {
    keyboardHeight: effectiveHeight,
    keyboardScreenY: effectiveScreenY,
    isKeyboardVisible: effectiveHeight > 0,
  };
}
