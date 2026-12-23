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

type AuthMode = "login" | "register";

export default function LoginScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
      style={styles.screen}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <View style={styles.logoBadge}>
            <Ionicons name="receipt" size={30} color="#FFFFFF" />
          </View>
          <Text style={styles.brand}>Slipt</Text>
          <Text style={styles.tagline}>
            Track what you borrowed. Check it off with proof.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.modeRow}>
            <Pressable
              style={[
                styles.modeTab,
                mode === "login" && styles.modeTabActive,
              ]}
              onPress={() => setMode("login")}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === "login" && styles.modeTabTextActive,
                ]}
              >
                Sign In
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.modeTab,
                mode === "register" && styles.modeTabActive,
              ]}
              onPress={() => setMode("register")}
            >
              <Text
                style={[
                  styles.modeTabText,
                  mode === "register" && styles.modeTabTextActive,
                ]}
              >
                Create Account
              </Text>
            </Pressable>
          </View>

          {mode === "register" ? (
            <>
              <Text style={styles.inputLabel}>Name</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Zawawi"
                autoCapitalize="words"
                value={name}
                onChangeText={setName}
              />
            </>
          ) : null}

          <Text style={styles.inputLabel}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
          />

          <Text style={styles.inputLabel}>
            {mode === "register" ? "Password (min 8 characters)" : "Password"}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Enter password"
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={() => void handleSubmit()}
          />

          <Pressable
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
            onPress={() => void handleSubmit()}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === "login" ? "Sign In" : "Create Account"}
              </Text>
            )}
          </Pressable>
        </View>

        <Text style={styles.serverHint}>Server: {API_BASE_URL}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F8FAFC" },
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
    backgroundColor: "#0F766E",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  brand: {
    fontSize: 30,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 14,
    color: "#475569",
    marginTop: 4,
    textAlign: "center",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  modeRow: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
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
  modeTabActive: {
    backgroundColor: "#FFFFFF",
  },
  modeTabText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#64748B",
  },
  modeTabTextActive: {
    color: "#0F766E",
    fontWeight: "700",
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  primaryBtn: {
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 22,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  serverHint: {
    textAlign: "center",
    fontSize: 11,
    color: "#94A3B8",
    marginTop: 18,
  },
});
