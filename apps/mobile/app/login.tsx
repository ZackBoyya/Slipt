import { Ionicons } from "@expo/vector-icons";
import { ComponentRef, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { API_BASE_URL } from "../src/api/client";
import { useAuth } from "../src/auth/AuthContext";
import { useAppTheme } from "../src/theme/ThemeContext";
import {
  triggerSelectionHaptic,
  triggerSuccessHaptic,
} from "../src/utils/haptics";
import { computeEffectiveKeyboardInset } from "../src/utils/keyboardMath";
import { useKeyboardInset } from "../src/utils/useKeyboardInset";

type AuthMode = "login" | "register";

export default function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const { colors } = useAppTheme();
  const { keyboardHeight, keyboardScreenY } = useKeyboardInset(true);
  const screenRef = useRef<ComponentRef<typeof View>>(null);
  const [layoutSize, setLayoutSize] = useState({ width: 0, height: 0 });
  const [containerTopY, setContainerTopY] = useState(0);
  const [baselineHeight, setBaselineHeight] = useState(0);

  function handleScreenLayout(event: LayoutChangeEvent) {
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
    screenRef.current?.measureInWindow((_x, y) => {
      if (Number.isFinite(y) && y >= 0) {
        setContainerTopY(y);
      }
    });
  }

  const effectiveKeyboardInset = computeEffectiveKeyboardInset({
    rawKeyboardHeight: keyboardHeight,
    keyboardScreenY,
    containerHeight: layoutSize.height,
    containerTopY,
    baselineHeight: baselineHeight || layoutSize.height,
    screenHeight: Dimensions.get("screen").height,
  });

  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode: AuthMode) {
    triggerSelectionHaptic();
    setMode(nextMode);
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  }

  async function handleSubmit() {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = name.trim();

    if (mode === "register" && !trimmedName) {
      Alert.alert("Name required", "Please enter your display name.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      Alert.alert("Invalid email", "Please enter a valid email address.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      Alert.alert(
        "Password too short",
        "Use at least 8 characters for your password."
      );
      return;
    }
    if (mode === "register" && password !== confirmPassword) {
      Alert.alert(
        "Passwords do not match",
        "Please make sure both password fields match."
      );
      return;
    }
    if (!password) {
      Alert.alert("Password required", "Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await signIn(trimmedEmail, password);
      } else {
        await signUp(trimmedName, trimmedEmail, password);
      }
      triggerSuccessHaptic();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Authentication failed";
      Alert.alert(
        mode === "login" ? "Sign in failed" : "Registration failed",
        message
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View
      ref={screenRef}
      onLayout={handleScreenLayout}
      style={[styles.screen, { backgroundColor: colors.bg }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 20 + effectiveKeyboardInset },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={false}
      >
        <View style={styles.hero}>
          <Image
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            source={require("../assets/icon.png")}
            style={styles.logoImage}
          />
          <Text style={[styles.brand, { color: colors.text }]}>Slipt</Text>
          <Text style={[styles.tagline, { color: colors.textMuted }]}>
            Track what you borrowed. Check it off with proof.
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={[styles.modeRow, { backgroundColor: colors.cardAlt }]}>
            <Pressable
              style={[
                styles.modeTab,
                mode === "login" && { backgroundColor: colors.card },
              ]}
              onPress={() => switchMode("login")}
            >
              <Text
                style={[
                  styles.modeTabText,
                  {
                    color:
                      mode === "login"
                        ? colors.primaryText
                        : colors.textMuted,
                    fontWeight: mode === "login" ? "700" : "600",
                  },
                ]}
              >
                Sign In
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.modeTab,
                mode === "register" && { backgroundColor: colors.card },
              ]}
              onPress={() => switchMode("register")}
            >
              <Text
                style={[
                  styles.modeTabText,
                  {
                    color:
                      mode === "register"
                        ? colors.primaryText
                        : colors.textMuted,
                    fontWeight: mode === "register" ? "700" : "600",
                  },
                ]}
              >
                Create Account
              </Text>
            </Pressable>
          </View>

          {mode === "register" ? (
            <>
              <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                Name
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
                placeholder="e.g. Zawawi"
                placeholderTextColor={colors.textSubtle}
                autoCapitalize="words"
                value={name}
                onChangeText={setName}
              />
            </>
          ) : null}

          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
            Email
          </Text>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            placeholder="you@example.com"
            placeholderTextColor={colors.textSubtle}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
          />

          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
            {mode === "register" ? "Password (min 8 characters)" : "Password"}
          </Text>
          <View
            style={[
              styles.passwordRow,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
              },
            ]}
          >
            <TextInput
              style={[styles.passwordInput, { color: colors.text }]}
              placeholder="Enter password"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={
                mode === "login" ? () => void handleSubmit() : undefined
              }
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                showPassword ? "Hide password" : "Show password"
              }
              hitSlop={8}
              style={styles.eyeBtn}
              onPress={() => setShowPassword((prev) => !prev)}
            >
              <Ionicons
                name={showPassword ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={colors.textMuted}
              />
            </Pressable>
          </View>

          {mode === "register" ? (
            <>
              <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                Confirm Password
              </Text>
              <View
                style={[
                  styles.passwordRow,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.border,
                  },
                ]}
              >
                <TextInput
                  style={[styles.passwordInput, { color: colors.text }]}
                  placeholder="Re-enter password"
                  placeholderTextColor={colors.textSubtle}
                  secureTextEntry={!showConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  onSubmitEditing={() => void handleSubmit()}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  hitSlop={8}
                  style={styles.eyeBtn}
                  onPress={() => setShowConfirmPassword((prev) => !prev)}
                >
                  <Ionicons
                    name={
                      showConfirmPassword ? "eye-off-outline" : "eye-outline"
                    }
                    size={20}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>
            </>
          ) : null}

          <Pressable
            style={[
              styles.primaryBtn,
              { backgroundColor: colors.primary },
              submitting && styles.btnDisabled,
            ]}
            onPress={() => void handleSubmit()}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text
                style={[styles.primaryBtnText, { color: colors.onPrimary }]}
              >
                {mode === "login" ? "Sign In" : "Create Account"}
              </Text>
            )}
          </Pressable>
        </View>

        <Text style={[styles.serverHint, { color: colors.textSubtle }]}>
          Server: {API_BASE_URL}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  hero: {
    alignItems: "center",
    marginBottom: 24,
  },
  logoImage: {
    width: 72,
    height: 72,
    borderRadius: 18,
    marginBottom: 12,
  },
  brand: {
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 14,
    marginTop: 4,
    textAlign: "center",
  },
  card: {
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
  },
  modeRow: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: "center",
  },
  modeTabText: {
    fontSize: 14,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingLeft: 12,
    paddingRight: 8,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 15,
  },
  eyeBtn: {
    padding: 6,
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 22,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: "700",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  serverHint: {
    textAlign: "center",
    fontSize: 11,
    marginTop: 18,
  },
});
