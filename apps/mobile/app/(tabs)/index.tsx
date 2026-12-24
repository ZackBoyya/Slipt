import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  API_BASE_URL,
  createFriend,
  deleteFriend,
  Friend,
  listFriends,
  updateFriend,
} from "../../src/api/client";
import { useAppTheme } from "../../src/theme/ThemeContext";
import { formatMyrFromCents } from "../../src/utils/currency";

export default function FriendsScreen() {
  const router = useRouter();
  const { colors, defaultCurrency } = useAppTheme();

  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [modalVisible, setModalVisible] = useState(false);
  const [editingFriend, setEditingFriend] = useState<Friend | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadFriends = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await listFriends();
      setFriends(data);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load friends";
      setError(`${message} (${API_BASE_URL})`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadFriends(false);
    }, [loadFriends])
  );

  const filteredFriends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return friends;
    }
    return friends.filter((f) => {
      const inName = f.name.toLowerCase().includes(q);
      const inPhone = f.phone ? f.phone.toLowerCase().includes(q) : false;
      const inEmail = f.email ? f.email.toLowerCase().includes(q) : false;
      return inName || inPhone || inEmail;
    });
  }, [friends, searchQuery]);

  const totalOpenCents = useMemo(
    () => friends.reduce((sum, friend) => sum + friend.open_cents, 0),
    [friends]
  );

  const openItemsTotal = useMemo(
    () => friends.reduce((sum, friend) => sum + friend.open_items_count, 0),
    [friends]
  );

  function openAddModal() {
    setEditingFriend(null);
    setName("");
    setPhone("");
    setEmail("");
    setModalVisible(true);
  }

  function openEditModal(friend: Friend) {
    setEditingFriend(friend);
    setName(friend.name);
    setPhone(friend.phone ?? "");
    setEmail(friend.email ?? "");
    setModalVisible(true);
  }

  async function handleSaveFriend() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert("Name required", "Please enter your friend's name.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingFriend) {
        await updateFriend(editingFriend.id, {
          name: trimmedName,
          phone: phone.trim() || null,
          email: email.trim() || null,
        });
      } else {
        await createFriend({
          name: trimmedName,
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
        });
      }
      setModalVisible(false);
      setEditingFriend(null);
      setName("");
      setPhone("");
      setEmail("");
      await loadFriends(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to save friend";
      Alert.alert("Could not save friend", message);
    } finally {
      setSubmitting(false);
    }
  }

  function confirmDeleteFriend(friend: Friend) {
    Alert.alert(
      "Delete Friend",
      `Delete ${friend.name} and all their borrowed items and settlements? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await deleteFriend(friend.id);
                await loadFriends(true);
              } catch (err) {
                Alert.alert(
                  "Delete failed",
                  err instanceof Error
                    ? err.message
                    : "Unable to delete friend"
                );
              }
            })();
          },
        },
      ]
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <FlatList
        data={filteredFriends}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFriends(true)}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View
              style={[styles.summaryCard, { backgroundColor: "#0F766E" }]}
            >
              <Text style={styles.brandTag}>SLIPT</Text>
              <Text style={styles.tagline}>
                Track what you borrowed. Check it off with proof.
              </Text>
              <View style={styles.divider} />
              <Text style={styles.summaryLabel}>
                Net Open Balance ({defaultCurrency})
              </Text>
              <Text style={styles.summaryAmount}>
                {formatMyrFromCents(totalOpenCents, defaultCurrency)}
              </Text>
              <Text style={styles.summaryMeta}>
                {openItemsTotal} open{" "}
                {openItemsTotal === 1 ? "item" : "items"} across{" "}
                {friends.length} {friends.length === 1 ? "friend" : "friends"}
              </Text>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Friends
              </Text>
              <Pressable
                style={[styles.addButton, { backgroundColor: colors.primary }]}
                onPress={openAddModal}
              >
                <Ionicons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.addButtonText}>Add Friend</Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons
                name="search-outline"
                size={18}
                color={colors.textSubtle}
              />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="Search friends by name, phone, or email..."
                placeholderTextColor={colors.textSubtle}
                value={searchQuery}
                onChangeText={setSearchQuery}
                autoCorrect={false}
              />
              {searchQuery.length > 0 ? (
                <Pressable onPress={() => setSearchQuery("")}>
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={colors.textSubtle}
                  />
                </Pressable>
              ) : null}
            </View>

            {error ? (
              <View
                style={[
                  styles.errorBanner,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.dangerBorder,
                  },
                ]}
              >
                <Ionicons
                  name="warning-outline"
                  size={18}
                  color={colors.danger}
                />
                <Text style={[styles.errorText, { color: colors.danger }]}>
                  {error}
                </Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={[
              styles.friendCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() =>
              router.push({
                pathname: "/friends/[id]",
                params: { id: item.id, name: item.name },
              })
            }
          >
            <View
              style={[styles.avatar, { backgroundColor: colors.primarySoft }]}
            >
              <Text style={[styles.avatarText, { color: colors.primaryText }]}>
                {item.name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.friendInfo}>
              <Text style={[styles.friendName, { color: colors.text }]}>
                {item.name}
              </Text>
              <Text style={[styles.friendMeta, { color: colors.textMuted }]}>
                {item.open_items_count === 0
                  ? "All settled up"
                  : `${item.open_items_count} unsettled ${
                      item.open_items_count === 1 ? "item" : "items"
                    }`}
              </Text>
            </View>
            <View style={styles.rightCluster}>
              <Text
                style={[
                  styles.friendBalance,
                  {
                    color:
                      item.open_cents === 0 ? colors.success : colors.text,
                  },
                ]}
              >
                {formatMyrFromCents(item.open_cents, defaultCurrency)}
              </Text>
              <View style={styles.rowActions}>
                <Pressable
                  hitSlop={6}
                  accessibilityLabel={`Edit ${item.name}`}
                  style={[
                    styles.iconBtn,
                    { backgroundColor: colors.cardAlt },
                  ]}
                  onPress={() => openEditModal(item)}
                >
                  <Ionicons
                    name="create-outline"
                    size={16}
                    color={colors.primary}
                  />
                </Pressable>
                <Pressable
                  hitSlop={6}
                  accessibilityLabel={`Delete ${item.name}`}
                  style={[
                    styles.iconBtn,
                    { backgroundColor: colors.dangerSoft },
                  ]}
                  onPress={() => confirmDeleteFriend(item)}
                >
                  <Ionicons
                    name="trash-outline"
                    size={16}
                    color={colors.danger}
                  />
                </Pressable>
              </View>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Loading your friends...
              </Text>
            </View>
          ) : searchQuery.trim().length > 0 ? (
            <View style={styles.emptyState}>
              <Ionicons
                name="search-outline"
                size={42}
                color={colors.textSubtle}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No matching friends
              </Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No friends matched &ldquo;{searchQuery.trim()}&rdquo;.
              </Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons
                name="people-outline"
                size={44}
                color={colors.textSubtle}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No friends added yet
              </Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Tap Add Friend to start tracking borrowed items and receipt
                proofs.
              </Text>
            </View>
          )
        }
      />

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {editingFriend ? "Edit Friend" : "Add Friend"}
              </Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Name *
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
              placeholder="e.g. Aiman"
              placeholderTextColor={colors.textSubtle}
              value={name}
              onChangeText={setName}
              autoFocus
            />

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Phone (optional)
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
              placeholder="e.g. +60123456789"
              placeholderTextColor={colors.textSubtle}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Email (optional)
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
              placeholder="e.g. aiman@example.com"
              placeholderTextColor={colors.textSubtle}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: colors.primary },
                submitting && styles.buttonDisabled,
              ]}
              onPress={() => void handleSaveFriend()}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {editingFriend ? "Update Friend" : "Save Friend"}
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
  listContent: { padding: 16, paddingBottom: 32 },
  headerBlock: { marginBottom: 8 },
  summaryCard: {
    borderRadius: 18,
    padding: 20,
    marginBottom: 18,
  },
  brandTag: {
    color: "#99F6E4",
    fontWeight: "800",
    fontSize: 12,
    letterSpacing: 1.8,
  },
  tagline: {
    color: "#ECFDF5",
    fontSize: 13,
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginVertical: 14,
  },
  summaryLabel: {
    color: "#CCFBF1",
    fontSize: 13,
    fontWeight: "600",
  },
  summaryAmount: {
    color: "#FFFFFF",
    fontSize: 32,
    fontWeight: "800",
    marginTop: 4,
  },
  summaryMeta: {
    color: "#CCFBF1",
    fontSize: 13,
    marginTop: 6,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: "700" },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    gap: 4,
  },
  addButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 10 : 6,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 2,
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { fontSize: 13, flex: 1 },
  friendCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: { fontWeight: "800", fontSize: 17 },
  friendInfo: { flex: 1, paddingRight: 8 },
  friendName: { fontSize: 16, fontWeight: "700" },
  friendMeta: { fontSize: 13, marginTop: 2 },
  rightCluster: { alignItems: "flex-end", gap: 6 },
  friendBalance: { fontSize: 15, fontWeight: "800" },
  rowActions: { flexDirection: "row", gap: 6 },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700" },
  emptyText: { fontSize: 14, textAlign: "center" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    paddingBottom: 30,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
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
    paddingVertical: 10,
    fontSize: 15,
  },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 20,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  buttonDisabled: { opacity: 0.6 },
});
