import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  API_BASE_URL,
  changePassword,
  checkServerHealth,
  listFriends,
  listItems,
} from "../src/api/client";
import { useAuth } from "../src/auth/AuthContext";
import {
  SupportedCurrency,
  ThemeMode,
  useAppTheme,
} from "../src/theme/ThemeContext";
import { formatMyrFromCents, formatShortDate } from "../src/utils/currency";

const THEME_OPTIONS: Array<{ key: ThemeMode; label: string; icon: "sunny-outline" | "moon-outline" | "phone-portrait-outline" }> = [
  { key: "light", label: "Light", icon: "sunny-outline" },
  { key: "dark", label: "Dark", icon: "moon-outline" },
  { key: "system", label: "System", icon: "phone-portrait-outline" },
];

const CURRENCY_OPTIONS: SupportedCurrency[] = ["MYR", "SGD", "USD"];

function csvEscape(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

export default function SettingsScreen() {
  const { user, signOut, updateDisplayName, removeAccount } = useAuth();
  const {
    colors,
    themeMode,
    setThemeMode,
    defaultCurrency,
    setDefaultCurrency,
  } = useAppTheme();

  const [displayName, setDisplayName] = useState(user?.name ?? "");
  const [savingName, setSavingName] = useState(false);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [checkingServer, setCheckingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(user?.name ?? "");
  }, [user?.name]);

  async function handleSaveName() {
    const trimmed = displayName.trim();
    if (!trimmed) {
      Alert.alert("Name required", "Display name cannot be empty.");
      return;
    }
    setSavingName(true);
    try {
      await updateDisplayName(trimmed);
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
    setSavingPassword(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setPasswordModalOpen(false);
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

  async function handleExportCsv() {
    setExporting(true);
    try {
      const [friends, items] = await Promise.all([listFriends(), listItems()]);
      const header = [
        "Friend",
        "Item",
        "Status",
        "Currency",
        "Total",
        "Paid",
        "Remaining",
        "Borrowed Date",
        "Settled Date",
        "Note",
      ].join(",");

      const rows = items.map((item) =>
        [
          csvEscape(item.friend_name),
          csvEscape(item.title),
          csvEscape(item.status),
          csvEscape(item.currency),
          csvEscape(formatMyrFromCents(item.amount_cents, item.currency)),
          csvEscape(formatMyrFromCents(item.allocated_cents, item.currency)),
          csvEscape(formatMyrFromCents(item.remaining_cents, item.currency)),
          csvEscape(formatShortDate(item.borrowed_at)),
          csvEscape(formatShortDate(item.settled_at)),
          csvEscape(item.note ?? ""),
        ].join(",")
      );

      const openTotalCents = friends.reduce((sum, f) => sum + f.open_cents, 0);
      const report = [
        `Slipt Ledger Export (${formatMyrFromCents(openTotalCents, defaultCurrency)} open)`,
        header,
        ...rows,
      ].join("\n");

      await Share.share({
        title: "Slipt Ledger Export",
        message: report,
      });
    } catch (err) {
      Alert.alert(
        "Export failed",
        err instanceof Error ? err.message : "Could not export ledger"
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleCheckServer() {
    setCheckingServer(true);
    setServerStatus(null);
    try {
      const res = await checkServerHealth();
      setServerStatus(`Online (${res.status}) · ${formatShortDate(res.timestamp)}`);
    } catch (err) {
      setServerStatus(
        err instanceof Error ? `Offline: ${err.message}` : "Offline"
      );
    } finally {
      setCheckingServer(false);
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
  const nameChanged =
    displayName.trim().length > 0 && displayName.trim() !== (user?.name ?? "");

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
          </View>

          <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
            Display Name
          </Text>
          <View style={styles.inlineRow}>
            <TextInput
              style={[
                styles.input,
                styles.inlineInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              placeholder="Your name"
              placeholderTextColor={colors.textSubtle}
              value={displayName}
              onChangeText={setDisplayName}
            />
            <Pressable
              style={[
                styles.saveSmallBtn,
                { backgroundColor: colors.primary },
                (!nameChanged || savingName) && styles.btnDisabled,
              ]}
              disabled={!nameChanged || savingName}
              onPress={() => void handleSaveName()}
            >
              {savingName ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.saveSmallBtnText}>Save</Text>
              )}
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
          <Pressable
            style={styles.actionRow}
            onPress={() => setPasswordModalOpen(true)}
          >
            <View style={styles.actionLeft}>
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={colors.primary}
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
          <Text style={[styles.inputLabel, { color: colors.textMuted, marginTop: 0 }]}>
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
                  onPress={() => void setThemeMode(option.key)}
                >
                  <Ionicons
                    name={option.icon}
                    size={16}
                    color={active ? colors.primary : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active ? colors.primary : colors.textMuted,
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
                  onPress={() => void setDefaultCurrency(curr)}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: active ? colors.primary : colors.textMuted,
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

        {/* Data & Server Section */}
        <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
          DATA & SERVER
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Pressable
            style={[styles.actionRow, styles.rowBorder, { borderBottomColor: colors.border }]}
            onPress={() => void handleExportCsv()}
            disabled={exporting}
          >
            <View style={styles.actionLeft}>
              <Ionicons
                name="download-outline"
                size={20}
                color={colors.primary}
              />
              <Text style={[styles.actionText, { color: colors.text }]}>
                Export Ledger Summary (CSV)
              </Text>
            </View>
            {exporting ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons
                name="share-outline"
                size={18}
                color={colors.textSubtle}
              />
            )}
          </Pressable>

          <Pressable
            style={styles.actionRow}
            onPress={() => void handleCheckServer()}
            disabled={checkingServer}
          >
            <View style={styles.actionLeft}>
              <Ionicons
                name="cloud-done-outline"
                size={20}
                color={colors.primary}
              />
              <View style={styles.serverInfo}>
                <Text style={[styles.actionText, { color: colors.text }]}>
                  Test Server Connection
                </Text>
                <Text
                  style={[styles.serverUrl, { color: colors.textMuted }]}
                  numberOfLines={1}
                >
                  {serverStatus || API_BASE_URL}
                </Text>
              </View>
            </View>
            {checkingServer ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons
                name="refresh-outline"
                size={18}
                color={colors.textSubtle}
              />
            )}
          </Pressable>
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
            style={[styles.actionRow, styles.rowBorder, { borderBottomColor: colors.border }]}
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

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPasswordModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[styles.modalCard, { backgroundColor: colors.card }]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Change Password
              </Text>
              <Pressable onPress={() => setPasswordModalOpen(false)}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Current Password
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
              placeholder="Enter current password"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry
              autoCapitalize="none"
              value={currentPassword}
              onChangeText={setCurrentPassword}
            />

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              New Password (min 8 characters)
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
              placeholder="Enter new password"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry
              autoCapitalize="none"
              value={newPassword}
              onChangeText={setNewPassword}
            />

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
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Update Password</Text>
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
        onRequestClose={() => setDeleteModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[styles.modalCard, { backgroundColor: colors.card }]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.danger }]}>
                Delete Account
              </Text>
              <Pressable onPress={() => setDeleteModalOpen(false)}>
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
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: colors.dangerBorder,
                  color: colors.text,
                },
              ]}
              placeholder="Enter password"
              placeholderTextColor={colors.textSubtle}
              secureTextEntry
              autoCapitalize="none"
              value={deletePassword}
              onChangeText={setDeletePassword}
            />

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
    marginBottom: 6,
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
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 12,
    marginBottom: 6,
  },
  inlineRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  inlineInput: { flex: 1 },
  saveSmallBtn: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 68,
  },
  saveSmallBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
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
  serverInfo: { flex: 1 },
  serverUrl: { fontSize: 12, marginTop: 2 },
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
