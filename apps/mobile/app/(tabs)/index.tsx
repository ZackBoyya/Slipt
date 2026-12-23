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
  Friend,
  listFriends,
} from "../../src/api/client";
import { formatMyrFromCents } from "../../src/utils/currency";

export default function FriendsScreen() {
  const router = useRouter();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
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

  const totalOpenCents = useMemo(
    () => friends.reduce((sum, friend) => sum + friend.open_cents, 0),
    [friends]
  );

  const openItemsTotal = useMemo(
    () => friends.reduce((sum, friend) => sum + friend.open_items_count, 0),
    [friends]
  );

  async function handleAddFriend() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert("Name required", "Please enter your friend's name.");
      return;
    }

    setSubmitting(true);
    try {
      await createFriend({
        name: trimmedName,
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
      });
      setName("");
      setPhone("");
      setEmail("");
      setModalVisible(false);
      await loadFriends(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unable to create friend";
      Alert.alert("Could not add friend", message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={friends}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFriends(true)}
            tintColor="#0F766E"
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.summaryCard}>
              <Text style={styles.brandTag}>SLIPT</Text>
              <Text style={styles.tagline}>
                Track what you borrowed. Check it off with proof.
              </Text>
              <View style={styles.divider} />
              <Text style={styles.summaryLabel}>Net Open Balance (MYR)</Text>
              <Text style={styles.summaryAmount}>
                {formatMyrFromCents(totalOpenCents)}
              </Text>
              <Text style={styles.summaryMeta}>
                {openItemsTotal} open{" "}
                {openItemsTotal === 1 ? "item" : "items"} across{" "}
                {friends.length} {friends.length === 1 ? "friend" : "friends"}
              </Text>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Friends</Text>
              <Pressable
                style={styles.addButton}
                onPress={() => setModalVisible(true)}
              >
                <Ionicons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.addButtonText}>Add Friend</Text>
              </Pressable>
            </View>

            {error ? (
              <View style={styles.errorBanner}>
                <Ionicons name="warning-outline" size={18} color="#B91C1C" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.friendCard}
            onPress={() =>
              router.push({
                pathname: "/friends/[id]",
                params: { id: item.id, name: item.name },
              })
            }
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {item.name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={styles.friendInfo}>
              <Text style={styles.friendName}>{item.name}</Text>
              <Text style={styles.friendMeta}>
                {item.open_items_count === 0
                  ? "All settled up"
                  : `${item.open_items_count} unsettled ${
                      item.open_items_count === 1 ? "item" : "items"
                    }`}
              </Text>
            </View>
            <View style={styles.balanceColumn}>
              <Text
                style={[
                  styles.friendBalance,
                  item.open_cents === 0 && styles.settledBalance,
                ]}
              >
                {formatMyrFromCents(item.open_cents)}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.emptyText}>Loading your friends...</Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="people-outline" size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No friends added yet</Text>
              <Text style={styles.emptyText}>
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
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Friend</Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#475569" />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Aiman"
              value={name}
              onChangeText={setName}
              autoFocus
            />

            <Text style={styles.inputLabel}>Phone (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. +60123456789"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            <Text style={styles.inputLabel}>Email (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. aiman@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Pressable
              style={[
                styles.primaryButton,
                submitting && styles.buttonDisabled,
              ]}
              onPress={() => void handleAddFriend()}
              disabled={submitting}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Save Friend</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  listContent: { padding: 16, paddingBottom: 32 },
  headerBlock: { marginBottom: 8 },
  summaryCard: {
    backgroundColor: "#0F766E",
    borderRadius: 18,
    padding: 20,
    marginBottom: 20,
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
  sectionTitle: { fontSize: 18, fontWeight: "700", color: "#0F172A" },
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0F766E",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    gap: 4,
  },
  addButtonText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: "#B91C1C", fontSize: 13, flex: 1 },
  friendCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#CCFBF1",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: { color: "#0F766E", fontWeight: "800", fontSize: 17 },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  friendMeta: { fontSize: 13, color: "#64748B", marginTop: 2 },
  balanceColumn: { alignItems: "flex-end", gap: 4 },
  friendBalance: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  settledBalance: { color: "#059669" },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#334155" },
  emptyText: { fontSize: 14, color: "#64748B", textAlign: "center" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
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
  modalTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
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
    paddingVertical: 10,
    fontSize: 15,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  primaryButton: {
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 20,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  buttonDisabled: { opacity: 0.6 },
});
