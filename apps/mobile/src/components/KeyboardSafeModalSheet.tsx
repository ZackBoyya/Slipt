import { Ionicons } from "@expo/vector-icons";
import { ComponentRef, ReactNode, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  LayoutChangeEvent,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useAppTheme } from "../theme/ThemeContext";
import {
  computeEffectiveKeyboardInset,
  computeSheetMaxHeight,
} from "../utils/keyboardMath";
import { useKeyboardInset } from "../utils/useKeyboardInset";

interface KeyboardSafeModalSheetProps {
  visible: boolean;
  title: string;
  titleColor?: string;
  onClose: () => void;
  children: ReactNode;
}

export function KeyboardSafeModalSheet({
  visible,
  title,
  titleColor,
  onClose,
  children,
}: KeyboardSafeModalSheetProps) {
  const { colors } = useAppTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { keyboardHeight, keyboardScreenY, isKeyboardVisible } =
    useKeyboardInset(visible);

  const backdropRef = useRef<ComponentRef<typeof View>>(null);
  const [layoutSize, setLayoutSize] = useState({ width: 0, height: 0 });
  const [containerTopY, setContainerTopY] = useState(0);
  const [baselineHeight, setBaselineHeight] = useState(0);

  useEffect(() => {
    if (!visible) {
      setLayoutSize({ width: 0, height: 0 });
      setContainerTopY(0);
      setBaselineHeight(0);
    }
  }, [visible]);

  function handleBackdropLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if (height <= 0) {
      return;
    }
    const widthChanged =
      layoutSize.width > 0 && Math.abs(width - layoutSize.width) > 1;
    setLayoutSize({ width, height });
    if (keyboardHeight === 0 || widthChanged || baselineHeight === 0) {
      setBaselineHeight(height);
    }
    backdropRef.current?.measureInWindow((_x, y) => {
      if (Number.isFinite(y) && y >= 0) {
        setContainerTopY(y);
      }
    });
  }

  function handleBackdropPress() {
    if (isKeyboardVisible) {
      Keyboard.dismiss();
      return;
    }
    onClose();
  }

  const containerHeight = layoutSize.height || windowHeight;
  const referenceHeight =
    baselineHeight || (layoutSize.width === windowWidth ? containerHeight : windowHeight);
  const effectiveInset = computeEffectiveKeyboardInset({
    rawKeyboardHeight: keyboardHeight,
    keyboardScreenY,
    containerHeight,
    containerTopY,
    baselineHeight: referenceHeight,
    screenHeight: Dimensions.get("screen").height,
  });
  const topSafeOffset =
    Platform.OS === "android" ? (StatusBar.currentHeight ?? 28) + 16 : 56;
  const sheetMaxHeight = computeSheetMaxHeight(
    containerHeight,
    effectiveInset,
    topSafeOffset
  );

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        ref={backdropRef}
        onLayout={handleBackdropLayout}
        style={[
          styles.backdrop,
          {
            backgroundColor: colors.overlay,
            paddingBottom: effectiveInset,
          },
        ]}
      >
        <Pressable
          accessibilityLabel="Close modal backdrop"
          style={styles.backdropDismiss}
          onPress={handleBackdropPress}
        />
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              maxHeight: sheetMaxHeight,
            },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: titleColor ?? colors.text }]}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
              hitSlop={8}
              onPress={onClose}
            >
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: effectiveInset > 0 ? 18 : 28 },
            ]}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdropDismiss: {
    flex: 1,
  },
  card: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    flex: 1,
    paddingRight: 12,
  },
  scrollContent: {
    paddingTop: 2,
  },
});
