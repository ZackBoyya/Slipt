import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { changePassword } from "../src/api/client";
import { useAuth } from "../src/auth/AuthContext";
import {
  SupportedCurrency,
  ThemeMode,
  useAppTheme,
} from "../src/theme/ThemeContext";
import {
  triggerSelectionHaptic,
  triggerSuccessHaptic,
} from "../src/utils/haptics";

const THEME_OPTIONS: Array<{
  key: ThemeMode;
  label: string;
  icon: "sunny-outline" | "moon-outline" | "phone-portrait-outline";
}> = [
  { key: "light", label: "Light", icon: "sunny-outline" },
  { key: "dark", label: "Dark", icon: "moon-outline" },
  { key: "system", label: "System", icon: "phone-portrait-outline" },
];

const CURRENCY_OPTIONS: SupportedCurrency[] = ["MYR", "SGD", "USD"];

export default function SettingsScreen() {
  const { user, signOut, updateDisplayName, removeAccount } = useAuth();
  const {
    colors,
    themeMode,
    setThemeMode,
    defaultCurrency,
    setDefaultCurrency,
  } = useAppTheme();

  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  function openEditNameModal() {
    setNameInput(user?.name ?? "");
    setNameModalOpen(true);
  }

  async function handleSaveName() {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      Alert.alert("Name required", "Display name cannot be empty.");
      return;
    }
    setSavingName(true);
    try {
      await updateDisplayName(trimmed);
      triggerSuccessHaptic();
      setNameModalOpen(false);
      Alert.alert("Profile updated", "Your display name has been saved.");
    } catch (err) {
      Alert.alert(
        "Update failed",
        err instanceof Error ? err.message : "Could not update name"
      );
    } finally {
      setSavingName(false);
    }
  }

  function openPasswordModal() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setPasswordModalOpen(true);
  }

  function closePasswordModal() {
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmNewPassword(false);
    setPasswordModalOpen(false);
  }

  async function handleChangePassword() {
    if (!currentPassword) {
      Alert.alert("Current password required", "Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      Alert.alert(
        "Password too short",
        "New password must be at least 8 characters."
      );
      return;
    }
    if (newPassword !== confirmNewPassword) {
      Alert.alert(
        "Passwords do not match",
        "Please make sure both new password fields match."
      );
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      triggerSuccessHaptic();
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      closePasswordModal();
      Alert.alert("Password updated", "Your password has been changed.");
    } catch (err) {
      Alert.alert(
        "Password change failed",
        err instanceof Error ? err.message : "Could not update password"
      );
    } finally {
      setSavingPassword(false);
    }
  }

  function confirmSignOut() {
    Alert.alert("Sign out", `Sign out from ${user?.email || "your account"}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: () => {
          void signOut();
        },
      },
    ]);
  }

  async function handleDeleteAccount() {
    if (!deletePassword) {
      Alert.alert("Password required", "Enter your password to confirm.");
      return;
    }
    setDeletingAccount(true);
    try {
      await removeAccount(deletePassword);
      setDeleteModalOpen(false);
      setDeletePassword("");
    } catch (err) {
      Alert.alert(
        "Could not delete account",
        err instanceof Error ? err.message : "Incorrect password"
      );
    } finally {
      setDeletingAccount(false);
    }
  }

  const appVersion = Constants.expoConfig?.version ?? "1.0.0";

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Profile Section */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          PROFILE
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.profileRow}>
            <View
              style={[styles.avatar, { backgroundColor: colors.primarySoft }]}
            >
              <Text style={[styles.avatarText, { color: colors.primaryText }]}>
                {(user?.name || "U").slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={[styles.profileName, { color: colors.text }]}>
                {user?.name || "User"}
              </Text>
              <Text style={[styles.profileEmail, { color: colors.textMuted }]}>
                {user?.email || "—"}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit display name"
              hitSlop={8}
              style={[
                styles.editProfileBtn,
                {
                  backgroundColor: colors.cardAlt,
                  borderColor: colors.border,
                },
              ]}
              onPress={openEditNameModal}
            >
              <Ionicons
                name="create-outline"
                size={18}
                color={colors.primaryText}
              />
            </Pressable>
          </View>
        </View>

        {/* Security Section */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          SECURITY
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Pressable style={styles.actionRow} onPress={openPasswordModal}>
            <View style={styles.actionLeft}>
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={colors.primaryText}
              />
              <Text style={[styles.actionText, { color: colors.text }]}>
                Change Password
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textSubtle}
            />
          </Pressable>
        </View>

        {/* Appearance & Preferences Section */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          APPEARANCE & PREFERENCES
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text
            style={[
              styles.inputLabel,
              { color: colors.textMuted, marginTop: 0 },
            ]}
          >
            Theme
          </Text>
          <View
            style={[
              styles.segmentRow,
              { backgroundColor: colors.cardAlt, borderColor: colors.border },
            ]}
          >
            {THEME_OPTIONS.map((option) => {
              const active = themeMode === option.key;
              return (
                <Pressable
                  key={option.key}
                  style={[
                    styles.segmentBtn,
                    active && { backgroundColor: colors.card },
                  ]}
                  onPress={() => {
                    triggerSelectionHaptic();
                    void setThemeMode(option.key);
                  }}
                >
                  <Ionicons
                    name={option.icon}
                    size={16}
                    color={active ? colors.primaryText : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active ? colors.primaryText : colors.textMuted,
                        fontWeight: active ? "700" : "600",
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
            Default Currency (for new items)
          </Text>
          <View
            style={[
              styles.segmentRow,
              { backgroundColor: colors.cardAlt, borderColor: colors.border },
            ]}
          >
            {CURRENCY_OPTIONS.map((curr) => {
              const active = defaultCurrency === curr;
              return (
                <Pressable
                  key={curr}
                  style={[
                    styles.segmentBtn,
                    active && { backgroundColor: colors.card },
                  ]}
                  onPress={() => {
                    triggerSelectionHaptic();
                    void setDefaultCurrency(curr);
                  }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active ? colors.primaryText : colors.textMuted,
                        fontWeight: active ? "700" : "600",
                      },
                    ]}
                  >
                    {curr}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Account Actions */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          ACCOUNT
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Pressable
            style={[
              styles.actionRow,
              styles.rowBorder,
              { borderBottomColor: colors.border },
            ]}
            onPress={confirmSignOut}
          >
            <View style={styles.actionLeft}>
              <Ionicons name="log-out-outline" size={20} color={colors.text} />
              <Text style={[styles.actionText, { color: colors.text }]}>
                Sign Out
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textSubtle}
            />
          </Pressable>

          <Pressable
            style={styles.actionRow}
            onPress={() => {
              setDeletePassword("");
              setShowDeletePassword(false);
              setDeleteModalOpen(true);
            }}
          >
            <View style={styles.actionLeft}>
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
              <Text style={[styles.actionText, { color: colors.danger }]}>
                Delete Account
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.danger}
            />
          </Pressable>
        </View>

        <Text style={[styles.footerText, { color: colors.textSubtle }]}>
          Slipt v{appVersion} · Track what you borrowed. Check it off with proof.
        </Text>
      </ScrollView>

      {/* Edit Display Name Modal */}
      <Modal
        visible={nameModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNameModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Edit Display Name
              </Text>
              <Pressable onPress={() => setNameModalOpen(false)}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Display Name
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
              placeholder="Your name"
              placeholderTextColor={colors.textSubtle}
              autoCapitalize="words"
              value={nameInput}
              onChangeText={setNameInput}
              autoFocus
            />

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: colors.primary },
                savingName && styles.btnDisabled,
              ]}
              disabled={savingName}
              onPress={() => void handleSaveName()}
            >
              {savingName ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: colors.onPrimary },
                  ]}
                >
                  Save Name
                </Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalOpen}
        transparent
        animationType="slide"
        onRequestClose={closePasswordModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Change Password
              </Text>
              <Pressable onPress={closePasswordModal}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Current Password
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
                placeholder="Enter current password"
                placeholderTextColor={colors.textSubtle}
                secureTextEntry={!showCurrentPassword}
                autoCapitalize="none"
                value={currentPassword}
                onChangeText={setCurrentPassword}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showCurrentPassword
                    ? "Hide current password"
                    : "Show current password"
                }
                hitSlop={8}
                style={styles.eyeBtn}
                onPress={() => setShowCurrentPassword((prev) => !prev)}
              >
                <Ionicons
                  name={showCurrentPassword ? "eye-off-outline" : "eye-outline"}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              New Password (min 8 characters)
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
                placeholder="Enter new password"
                placeholderTextColor={colors.textSubtle}
                secureTextEntry={!showNewPassword}
                autoCapitalize="none"
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showNewPassword ? "Hide new password" : "Show new password"
                }
                hitSlop={8}
                style={styles.eyeBtn}
                onPress={() => setShowNewPassword((prev) => !prev)}
              >
                <Ionicons
                  name={showNewPassword ? "eye-off-outline" : "eye-outline"}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Confirm New Password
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
                placeholder="Re-enter new password"
                placeholderTextColor={colors.textSubtle}
                secureTextEntry={!showConfirmNewPassword}
                autoCapitalize="none"
                value={confirmNewPassword}
                onChangeText={setConfirmNewPassword}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showConfirmNewPassword
                    ? "Hide confirm new password"
                    : "Show confirm new password"
                }
                hitSlop={8}
                style={styles.eyeBtn}
                onPress={() => setShowConfirmNewPassword((prev) => !prev)}
              >
                <Ionicons
                  name={
                    showConfirmNewPassword ? "eye-off-outline" : "eye-outline"
                  }
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: colors.primary },
                savingPassword && styles.btnDisabled,
              ]}
              disabled={savingPassword}
              onPress={() => void handleChangePassword()}
            >
              {savingPassword ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text
                  style={[
                    styles.primaryButtonText,
                    { color: colors.onPrimary },
                  ]}
                >
                  Update Password
                </Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Delete Account Modal */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setShowDeletePassword(false);
          setDeleteModalOpen(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.danger }]}>
                Delete Account
              </Text>
              <Pressable
                onPress={() => {
                  setShowDeletePassword(false);
                  setDeleteModalOpen(false);
                }}
              >
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.warningBody, { color: colors.textMuted }]}>
              This permanently deletes your account, friends, borrowed items,
              settlements, and stored receipt images. Enter your password to
              confirm.
            </Text>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Password
            </Text>
            <View
              style={[
                styles.passwordRow,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.dangerBorder,
                },
              ]}
            >
              <TextInput
                style={[styles.passwordInput, { color: colors.text }]}
                placeholder="Enter password"
                placeholderTextColor={colors.textSubtle}
                secureTextEntry={!showDeletePassword}
                autoCapitalize="none"
                value={deletePassword}
                onChangeText={setDeletePassword}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showDeletePassword ? "Hide password" : "Show password"
                }
                hitSlop={8}
                style={styles.eyeBtn}
                onPress={() => setShowDeletePassword((prev) => !prev)}
              >
                <Ionicons
                  name={showDeletePassword ? "eye-off-outline" : "eye-outline"}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: colors.danger },
                deletingAccount && styles.btnDisabled,
              ]}
              disabled={deletingAccount}
              onPress={() => void handleDeleteAccount()}
            >
              {deletingAccount ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  Permanently Delete Account
                </Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 36 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 14,
    paddingHorizontal: 4,
  },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 20, fontWeight: "800" },
  profileInfo: { flex: 1 },
  profileName: { fontSize: 17, fontWeight: "700" },
  profileEmail: { fontSize: 13, marginTop: 2 },
  editProfileBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
    paddingVertical: 10,
    fontSize: 15,
  },
  eyeBtn: {
    padding: 6,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  rowBorder: {
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  actionLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  actionText: { fontSize: 15, fontWeight: "600" },
  segmentRow: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
  },
  segmentText: { fontSize: 13 },
  footerText: {
    textAlign: "center",
    fontSize: 12,
    marginTop: 26,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 32,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  warningBody: { fontSize: 14, lineHeight: 20, marginBottom: 4 },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 18,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  btnDisabled: { opacity: 0.55 },
});
