import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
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

type AuthMode = "login" | "register";

export default function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const { colors } = useAppTheme();

  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setConfirmPassword("");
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
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={[styles.screen, { backgroundColor: colors.bg }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <View style={[styles.logoBadge, { backgroundColor: colors.primary }]}>
            <Ionicons name="receipt" size={30} color={colors.onPrimary} />
          </View>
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
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: colors.inputBg,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            placeholder="Enter password"
            placeholderTextColor={colors.textSubtle}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={
              mode === "login" ? () => void handleSubmit() : undefined
            }
          />

          {mode === "register" ? (
            <>
              <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                Confirm Password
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
                placeholder="Re-enter password"
                placeholderTextColor={colors.textSubtle}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                onSubmitEditing={() => void handleSubmit()}
              />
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
    </KeyboardAvoidingView>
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
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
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
