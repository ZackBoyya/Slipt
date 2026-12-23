import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  DebtItem,
  LinkedReceipt,
  listItems,
} from "../../src/api/client";
import { formatMyrFromCents, formatShortDate } from "../../src/utils/currency";

interface ViewerPayload {
  itemTitle: string;
  friendName: string;
  receipt: LinkedReceipt;
}

export default function HistoryScreen() {
  const [items, setItems] = useState<DebtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ViewerPayload | null>(
    null
  );

  const loadSettledItems = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await listItems({ status: "settled" });
      setItems(data);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load settled history";
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadSettledItems(false);
    }, [loadSettledItems])
  );

  const totalSettledCents = useMemo(
    () => items.reduce((sum, item) => sum + item.amount_cents, 0),
    [items]
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadSettledItems(true)}
            tintColor="#0F766E"
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Total Settled (MYR)</Text>
              <Text style={styles.summaryAmount}>
                {formatMyrFromCents(totalSettledCents)}
              </Text>
              <Text style={styles.summaryMeta}>
                {items.length} checked-off{" "}
                {items.length === 1 ? "item" : "items"} with proof history
              </Text>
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
          <View style={styles.itemCard}>
            <View style={styles.itemTopRow}>
              <View style={styles.itemHeading}>
                <Text style={styles.itemTitle}>{item.title}</Text>
                <Text style={styles.itemMeta}>
                  {item.friend_name} · Settled {formatShortDate(item.settled_at)}
                </Text>
              </View>
              <View style={styles.amountCol}>
                <Text style={styles.amountText}>
                  {formatMyrFromCents(item.amount_cents, item.currency)}
                </Text>
                <View style={styles.settledBadge}>
                  <Ionicons
                    name="checkmark-circle"
                    size={13}
                    color="#047857"
                  />
                  <Text style={styles.settledBadgeText}>SETTLED</Text>
                </View>
              </View>
            </View>

            {item.receipts.length > 0 ? (
              <View style={styles.receiptRow}>
                {item.receipts.map((proof) => (
                  <Pressable
                    key={`${proof.settlement_id}-${proof.receipt_id ?? "none"}`}
                    style={styles.receiptChip}
                    onPress={() =>
                      setSelectedReceipt({
                        itemTitle: item.title,
                        friendName: item.friend_name,
                        receipt: proof,
                      })
                    }
                  >
                    <Ionicons
                      name={
                        proof.receipt_id
                          ? "document-attach-outline"
                          : "cash-outline"
                      }
                      size={14}
                      color="#0F766E"
                    />
                    <Text style={styles.receiptChipText} numberOfLines={1}>
                      {proof.original_filename
                        ? `Receipt: ${proof.original_filename}`
                        : `Payment ${formatMyrFromCents(
                            proof.allocated_cents,
                            item.currency
                          )}`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.emptyText}>Loading settled items...</Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="receipt-outline" size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No settled items yet</Text>
              <Text style={styles.emptyText}>
                Open a friend ledger, select items, attach a receipt, and check
                them off.
              </Text>
            </View>
          )
        }
      />

      <Modal
        visible={selectedReceipt !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedReceipt(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Settlement Proof</Text>
              <Pressable onPress={() => setSelectedReceipt(null)}>
                <Ionicons name="close" size={24} color="#475569" />
              </Pressable>
            </View>

            {selectedReceipt ? (
              <ScrollView contentContainerStyle={styles.modalBody}>
                <Text style={styles.proofTitle}>
                  {selectedReceipt.itemTitle}
                </Text>
                <Text style={styles.proofSubtitle}>
                  {selectedReceipt.friendName} ·{" "}
                  {formatMyrFromCents(selectedReceipt.receipt.allocated_cents)}{" "}
                  · {formatShortDate(selectedReceipt.receipt.settled_at)}
                </Text>

                {selectedReceipt.receipt.preview_url ? (
                  <View style={styles.imageFrame}>
                    <Image
                      source={{ uri: selectedReceipt.receipt.preview_url }}
                      style={styles.receiptImage}
                      resizeMode="contain"
                    />
                  </View>
                ) : (
                  <View style={styles.noImageBox}>
                    <Ionicons
                      name="image-outline"
                      size={32}
                      color="#94A3B8"
                    />
                    <Text style={styles.noImageText}>
                      No receipt image attached to this settlement.
                    </Text>
                  </View>
                )}

                {selectedReceipt.receipt.receipt_id ? (
                  <View style={styles.metaBox}>
                    <Text style={styles.metaLabel}>Filename</Text>
                    <Text style={styles.metaValue}>
                      {selectedReceipt.receipt.original_filename || "—"}
                    </Text>

                    <Text style={styles.metaLabel}>MIME Type</Text>
                    <Text style={styles.metaValue}>
                      {selectedReceipt.receipt.mime_type || "—"}
                    </Text>

                    <Text style={styles.metaLabel}>Bucket</Text>
                    <Text style={styles.metaValue}>
                      {selectedReceipt.receipt.bucket || "—"}
                    </Text>

                    <Text style={styles.metaLabel}>Object Key</Text>
                    <Text style={styles.metaValue}>
                      {selectedReceipt.receipt.object_key || "—"}
                    </Text>
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  listContent: { padding: 16, paddingBottom: 32 },
  headerBlock: { marginBottom: 14 },
  summaryCard: {
    backgroundColor: "#ECFDF5",
    borderColor: "#A7F3D0",
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
  },
  summaryLabel: { fontSize: 13, fontWeight: "600", color: "#065F46" },
  summaryAmount: {
    fontSize: 28,
    fontWeight: "800",
    color: "#064E3B",
    marginTop: 4,
  },
  summaryMeta: { fontSize: 13, color: "#047857", marginTop: 4 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  errorText: { color: "#B91C1C", fontSize: 13, flex: 1 },
  itemCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  itemTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  itemHeading: { flex: 1 },
  itemTitle: { fontSize: 16, fontWeight: "700", color: "#0F172A" },
  itemMeta: { fontSize: 13, color: "#64748B", marginTop: 3 },
  amountCol: { alignItems: "flex-end", gap: 4 },
  amountText: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  settledBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#D1FAE5",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  settledBadgeText: { fontSize: 10, fontWeight: "800", color: "#047857" },
  receiptRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  receiptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F0FDFA",
    borderColor: "#99F6E4",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: "100%",
  },
  receiptChipText: { color: "#0F766E", fontSize: 12, fontWeight: "600" },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#334155" },
  emptyText: { fontSize: 14, color: "#64748B", textAlign: "center" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    padding: 18,
  },
  modalCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    maxHeight: "86%",
    overflow: "hidden",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  modalTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  modalBody: { padding: 18, gap: 10 },
  proofTitle: { fontSize: 17, fontWeight: "700", color: "#0F172A" },
  proofSubtitle: { fontSize: 13, color: "#64748B" },
  imageFrame: {
    backgroundColor: "#F1F5F9",
    borderRadius: 12,
    overflow: "hidden",
    height: 260,
    marginTop: 6,
  },
  receiptImage: { width: "100%", height: "100%" },
  noImageBox: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    borderWidth: 1,
    borderRadius: 12,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  noImageText: { fontSize: 13, color: "#64748B", textAlign: "center" },
  metaBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 2,
  },
  metaLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748B",
    marginTop: 6,
    textTransform: "uppercase",
  },
  metaValue: { fontSize: 13, color: "#0F172A", fontWeight: "500" },
});
