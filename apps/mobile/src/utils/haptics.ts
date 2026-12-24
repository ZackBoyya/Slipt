import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export function triggerSelectionHaptic(): void {
  if (Platform.OS === "web") {
    return;
  }
  void Haptics.selectionAsync().catch(() => {});
}

export function triggerLightHaptic(): void {
  if (Platform.OS === "web") {
    return;
  }
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function triggerSuccessHaptic(): void {
  if (Platform.OS === "web") {
    return;
  }
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => {}
  );
}

export function triggerWarningHaptic(): void {
  if (Platform.OS === "web") {
    return;
  }
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
    () => {}
  );
}
