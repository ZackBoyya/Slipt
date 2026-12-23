import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Stack, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  createItem,
  createSettlement,
  DebtItem,
  Friend,
  getFriend,
  listItems,
  registerReceipt,
  uploadReceiptToTarget,
} from "../../src/api/client";
import {
  centsToMyrInput,
  formatMyrFromCents,
  formatShortDate,
  parseMyrInputToCents,
} from "../../src/utils/currency";

type FilterMode = "all" | "unsettled" | "settled";

interface PickedReceipt {
  uri: string;
  filename: string;
  mimeType: string;
  fileSize?: number;
}

export default function FriendLedgerScreen() {
  const params = useLocalSearchParams<{ id: string; name?: string }>();
  const friendId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [friend, setFriend] = useState<Friend | null>(null);
  const [items, setItems] = useState<DebtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  // Add Borrowed Item modal state
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [itemTitle, setItemTitle] = useState("");
  const [itemAmount, setItemAmount] = useState("");
  const [itemNote, setItemNote] = useState("");
  const [savingItem, setSavingItem] = useState(false);

  // Multi-item selection & Settle with Receipt modal state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [settleOpen, setSettleOpen] = useState(false);
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [settlementNote, setSettlementNote] = useState("");
  const [pickedReceipt, setPickedReceipt] = useState<PickedReceipt | null>(
    null
  );
  const [settling, setSettling] = useState(false);

  const loadLedger = useCallback(
    async (isRefresh = false) => {
      if (!friendId) {
        return;
      }
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [friendData, itemsData] = await Promise.all([
          getFriend(friendId),
          listItems({ friend_id: friendId }),
        ]);
        setFriend(friendData);
        setItems(itemsData);
        setSelectedIds((prev) => {
          const next = new Set<string>();
          for (const item of itemsData) {
            if (prev.has(item.id) && item.status !== "settled") {
              next.add(item.id);
            }
          }
          return next;
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to load friend ledger";
        setError(message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [friendId]
  );

  useFocusEffect(
    useCallback(() => {
      void loadLedger(false);
    }, [loadLedger])
  );

  const filteredItems = useMemo(() => {
    if (filterMode === "unsettled") {
      return items.filter((item) => item.status !== "settled");
    }
    if (filterMode === "settled") {
      return items.filter((item) => item.status === "settled");
    }
    return items;
  }, [items, filterMode]);

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.id)),
    [items, selectedIds]
  );

  const settlementPreview = useMemo(() => {
    let totalCents = 0;
    const errors: Record<string, string> = {};
    const allocations: Array<{ debt_item_id: string; allocated_cents: number }> =
      [];

    for (const item of selectedItems) {
      const raw = allocInputs[item.id] ?? "";
      const parsed = parseMyrInputToCents(raw);
      if (parsed === null) {
        errors[item.id] = "Enter a valid MYR amount (e.g. 12.50)";
        continue;
      }
      if (parsed > item.remaining_cents) {
        errors[item.id] = `Max ${formatMyrFromCents(
          item.remaining_cents,
          item.currency
        )}`;
        continue;
      }
      totalCents += parsed;
      allocations.push({
        debt_item_id: item.id,
        allocated_cents: parsed,
      });
    }

    return {
      totalCents,
      errors,
      allocations,
      isValid:
        selectedItems.length > 0 &&
        allocations.length === selectedItems.length &&
        totalCents > 0,
    };
  }, [selectedItems, allocInputs]);

  function toggleItemSelection(item: DebtItem) {
    if (item.status === "settled") {
      return;
    }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });
  }

  function openSettleModal() {
    const initialInputs: Record<string, string> = {};
    for (const item of selectedItems) {
      initialInputs[item.id] = centsToMyrInput(item.remaining_cents);
    }
    setAllocInputs(initialInputs);
    setSettlementNote("");
    setPickedReceipt(null);
    setSettleOpen(true);
  }

  async function handleAddItem() {
    const trimmedTitle = itemTitle.trim();
    if (!trimmedTitle) {
      Alert.alert("Title required", "Enter what was borrowed.");
      return;
    }
    const parsedCents = parseMyrInputToCents(itemAmount);
    if (parsedCents === null) {
      Alert.alert(
        "Invalid amount",
        "Enter a positive MYR amount with up to 2 decimal places (e.g. 18.50)."
      );
      return;
    }
    if (!friendId) {
      return;
    }

    setSavingItem(true);
    try {
      await createItem({
        friend_id: friendId,
        title: trimmedTitle,
        amount_cents: parsedCents,
        note: itemNote.trim() || undefined,
        currency: "MYR",
      });
      setItemTitle("");
      setItemAmount("");
      setItemNote("");
      setAddItemOpen(false);
      await loadLedger(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to add borrowed item";
      Alert.alert("Could not save item", message);
    } finally {
      setSavingItem(false);
    }
  }

  function mapAssetToReceipt(asset: ImagePicker.ImagePickerAsset): PickedReceipt {
    const inferredName =
      asset.fileName ||
      asset.uri.split("/").pop() ||
      `receipt-${Date.now()}.jpg`;
    const inferredMime =
      asset.mimeType ||
      (inferredName.toLowerCase().endsWith(".png")
        ? "image/png"
        : "image/jpeg");
    return {
      uri: asset.uri,
      filename: inferredName,
      mimeType: inferredMime,
      fileSize: asset.fileSize,
    };
  }

  async function pickReceiptFromLibrary() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission required",
        "Allow photo library access to attach a receipt image."
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets.length > 0) {
      setPickedReceipt(mapAssetToReceipt(result.assets[0]));
    }
  }

  async function captureReceiptWithCamera() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "Permission required",
        "Allow camera access to capture a photo of your receipt."
      );
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.85,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets.length > 0) {
      setPickedReceipt(mapAssetToReceipt(result.assets[0]));
    }
  }

  async function handleConfirmSettlement() {
    if (!friendId || !settlementPreview.isValid) {
      Alert.alert(
        "Check allocations",
        "Please make sure every selected item has a valid MYR allocation."
      );
      return;
    }

    setSettling(true);
    try {
      let receiptId: string | null = null;
      let uploadWarning: string | null = null;

      if (pickedReceipt) {
        const registered = await registerReceipt({
          friend_id: friendId,
          original_filename: pickedReceipt.filename,
          mime_type: pickedReceipt.mimeType,
          size_bytes: pickedReceipt.fileSize,
        });
        receiptId = registered.receipt.id;

        const uploaded = await uploadReceiptToTarget(
          pickedReceipt.uri,
          registered.upload_target
        );
        if (!uploaded) {
          uploadWarning =
            "Receipt metadata was saved, but direct upload to MinIO/R2 could not reach storage from this device.";
        }
      }

      await createSettlement({
        friend_id: friendId,
        receipt_id: receiptId,
        currency: "MYR",
        paid_amount_cents: settlementPreview.totalCents,
        note: settlementNote.trim() || null,
        allocations: settlementPreview.allocations,
      });

      setSettleOpen(false);
      setSelectedIds(new Set());
      setPickedReceipt(null);
      await loadLedger(true);

      if (uploadWarning) {
        Alert.alert("Settlement recorded", uploadWarning);
      } else {
        Alert.alert(
          "Settlement recorded",
          `Checked off ${formatMyrFromCents(settlementPreview.totalCents)}.`
        );
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to record settlement";
      Alert.alert("Settlement failed", message);
    } finally {
      setSettling(false);
    }
  }

  const displayName =
    friend?.name || (Array.isArray(params.name) ? params.name[0] : params.name) || "Friend Ledger";

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: displayName }} />

      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          selectedItems.length > 0 && styles.listContentWithBar,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadLedger(true)}
            tintColor="#0F766E"
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryLabel}>Open Balance</Text>
              <Text style={styles.summaryAmount}>
                {formatMyrFromCents(friend?.open_cents ?? 0)}
              </Text>
              <Text style={styles.summaryMeta}>
                Tap open or partial items below to settle together with a
                receipt.
              </Text>
              <Pressable
                style={styles.addItemBtn}
                onPress={() => setAddItemOpen(true)}
              >
                <Ionicons name="add-circle-outline" size={18} color="#0F766E" />
                <Text style={styles.addItemBtnText}>Add Borrowed Item</Text>
              </Pressable>
            </View>

            <View style={styles.filterRow}>
              {(["all", "unsettled", "settled"] as FilterMode[]).map((mode) => (
                <Pressable
                  key={mode}
                  style={[
                    styles.filterPill,
                    filterMode === mode && styles.filterPillActive,
                  ]}
                  onPress={() => setFilterMode(mode)}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      filterMode === mode && styles.filterPillTextActive,
                    ]}
                  >
                    {mode === "all"
                      ? "All"
                      : mode === "unsettled"
                        ? "Unsettled"
                        : "Settled"}
                  </Text>
                </Pressable>
              ))}
            </View>

            {error ? (
              <View style={styles.errorBanner}>
                <Ionicons name="warning-outline" size={18} color="#B91C1C" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const isSelected = selectedIds.has(item.id);
          const isSettled = item.status === "settled";
          return (
            <Pressable
              style={[
                styles.itemCard,
                isSelected && styles.itemCardSelected,
                isSettled && styles.itemCardSettled,
              ]}
              onPress={() => toggleItemSelection(item)}
            >
              <View style={styles.itemRow}>
                <View style={styles.checkboxSlot}>
                  {isSettled ? (
                    <Ionicons
                      name="checkmark-circle"
                      size={24}
                      color="#059669"
                    />
                  ) : (
                    <Ionicons
                      name={isSelected ? "checkbox" : "square-outline"}
                      size={24}
                      color={isSelected ? "#0F766E" : "#94A3B8"}
                    />
                  )}
                </View>

                <View style={styles.itemBody}>
                  <View style={styles.itemHeaderRow}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <View
                      style={[
                        styles.statusBadge,
                        item.status === "settled"
                          ? styles.badgeSettled
                          : item.status === "partial"
                            ? styles.badgePartial
                            : styles.badgeOpen,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          item.status === "settled"
                            ? styles.badgeTextSettled
                            : item.status === "partial"
                              ? styles.badgeTextPartial
                              : styles.badgeTextOpen,
                        ]}
                      >
                        {item.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.itemDate}>
                    Borrowed {formatShortDate(item.borrowed_at)}
                    {item.note ? ` · ${item.note}` : ""}
                  </Text>

                  <View style={styles.amountsRow}>
                    <Text style={styles.amountMeta}>
                      Total:{" "}
                      <Text style={styles.amountMetaBold}>
                        {formatMyrFromCents(item.amount_cents, item.currency)}
                      </Text>
                    </Text>
                    <Text style={styles.amountMeta}>
                      Paid:{" "}
                      <Text style={styles.amountMetaBold}>
                        {formatMyrFromCents(item.allocated_cents, item.currency)}
                      </Text>
                    </Text>
                    <Text style={styles.amountMeta}>
                      Left:{" "}
                      <Text style={styles.remainingText}>
                        {formatMyrFromCents(item.remaining_cents, item.currency)}
                      </Text>
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.emptyText}>Loading ledger...</Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="list-outline" size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No items here</Text>
              <Text style={styles.emptyText}>
                Add a borrowed item to start tracking balances with{" "}
                {displayName}.
              </Text>
            </View>
          )
        }
      />

      {selectedItems.length > 0 ? (
        <View style={styles.bottomBar}>
          <View>
            <Text style={styles.bottomBarCount}>
              {selectedItems.length} selected
            </Text>
            <Text style={styles.bottomBarTotal}>
              {formatMyrFromCents(
                selectedItems.reduce((sum, i) => sum + i.remaining_cents, 0)
              )}{" "}
              remaining
            </Text>
          </View>
          <Pressable style={styles.settleCta} onPress={openSettleModal}>
            <Ionicons name="receipt-outline" size={18} color="#FFFFFF" />
            <Text style={styles.settleCtaText}>Settle with Receipt</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Add Borrowed Item Modal */}
      <Modal
        visible={addItemOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddItemOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Borrowed Item</Text>
              <Pressable onPress={() => setAddItemOpen(false)}>
                <Ionicons name="close" size={24} color="#475569" />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Title *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Nasi Lemak lunch"
              value={itemTitle}
              onChangeText={setItemTitle}
              autoFocus
            />

            <Text style={styles.inputLabel}>Amount (MYR) *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 18.50"
              keyboardType="decimal-pad"
              value={itemAmount}
              onChangeText={setItemAmount}
            />

            <Text style={styles.inputLabel}>Note (optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Paid via DuitNow"
              value={itemNote}
              onChangeText={setItemNote}
            />

            <Pressable
              style={[
                styles.primaryButton,
                savingItem && styles.buttonDisabled,
              ]}
              onPress={() => void handleAddItem()}
              disabled={savingItem}
            >
              {savingItem ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Save Item</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Multi-Item Settle with Receipt Modal */}
      <Modal
        visible={settleOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSettleOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, styles.settleModalCard]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Settle with Receipt</Text>
              <Pressable onPress={() => setSettleOpen(false)}>
                <Ionicons name="close" size={24} color="#475569" />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.settleScroll}>
              <Text style={styles.inputLabel}>Allocations (MYR)</Text>
              {selectedItems.map((item) => {
                const fieldError = settlementPreview.errors[item.id];
                return (
                  <View key={item.id} style={styles.allocRow}>
                    <View style={styles.allocInfo}>
                      <Text style={styles.allocTitle}>{item.title}</Text>
                      <Text style={styles.allocMax}>
                        Remaining:{" "}
                        {formatMyrFromCents(item.remaining_cents, item.currency)}
                      </Text>
                      {fieldError ? (
                        <Text style={styles.allocError}>{fieldError}</Text>
                      ) : null}
                    </View>
                    <TextInput
                      style={[
                        styles.allocInput,
                        fieldError && styles.allocInputError,
                      ]}
                      keyboardType="decimal-pad"
                      value={allocInputs[item.id] ?? ""}
                      onChangeText={(text) =>
                        setAllocInputs((prev) => ({ ...prev, [item.id]: text }))
                      }
                    />
                  </View>
                );
              })}

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total Payment</Text>
                <Text style={styles.totalValue}>
                  {formatMyrFromCents(settlementPreview.totalCents)}
                </Text>
              </View>

              <Text style={styles.inputLabel}>Receipt Proof (Optional)</Text>
              <View style={styles.pickerRow}>
                <Pressable
                  style={styles.pickerBtn}
                  onPress={() => void pickReceiptFromLibrary()}
                >
                  <Ionicons name="images-outline" size={18} color="#0F766E" />
                  <Text style={styles.pickerBtnText}>Choose Photo</Text>
                </Pressable>
                <Pressable
                  style={styles.pickerBtn}
                  onPress={() => void captureReceiptWithCamera()}
                >
                  <Ionicons name="camera-outline" size={18} color="#0F766E" />
                  <Text style={styles.pickerBtnText}>Take Photo</Text>
                </Pressable>
              </View>

              {pickedReceipt ? (
                <View style={styles.pickedPreviewCard}>
                  <Image
                    source={{ uri: pickedReceipt.uri }}
                    style={styles.pickedImage}
                    resizeMode="cover"
                  />
                  <View style={styles.pickedInfo}>
                    <Text style={styles.pickedName} numberOfLines={1}>
                      {pickedReceipt.filename}
                    </Text>
                    <Text style={styles.pickedMeta}>
                      {pickedReceipt.mimeType}
                    </Text>
                  </View>
                  <Pressable onPress={() => setPickedReceipt(null)}>
                    <Ionicons name="trash-outline" size={20} color="#B91C1C" />
                  </Pressable>
                </View>
              ) : null}

              <Text style={styles.inputLabel}>Settlement Note (optional)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. DuitNow ref #842109"
                value={settlementNote}
                onChangeText={setSettlementNote}
              />

              <Pressable
                style={[
                  styles.primaryButton,
                  (!settlementPreview.isValid || settling) &&
                    styles.buttonDisabled,
                ]}
                onPress={() => void handleConfirmSettlement()}
                disabled={!settlementPreview.isValid || settling}
              >
                {settling ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryButtonText}>
                    Confirm Settlement (
                    {formatMyrFromCents(settlementPreview.totalCents)})
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  listContent: { padding: 16, paddingBottom: 36 },
  listContentWithBar: { paddingBottom: 110 },
  headerBlock: { marginBottom: 12 },
  summaryCard: {
    backgroundColor: "#0F766E",
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
  },
  summaryLabel: { color: "#CCFBF1", fontSize: 13, fontWeight: "600" },
  summaryAmount: {
    color: "#FFFFFF",
    fontSize: 30,
    fontWeight: "800",
    marginTop: 4,
  },
  summaryMeta: { color: "#CCFBF1", fontSize: 13, marginTop: 6 },
  addItemBtn: {
    marginTop: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  addItemBtnText: { color: "#0F766E", fontWeight: "700", fontSize: 14 },
  filterRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#E2E8F0",
  },
  filterPillActive: { backgroundColor: "#0F766E" },
  filterPillText: { fontSize: 13, fontWeight: "600", color: "#334155" },
  filterPillTextActive: { color: "#FFFFFF" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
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
  itemCardSelected: {
    borderColor: "#0F766E",
    backgroundColor: "#F0FDFA",
  },
  itemCardSettled: {
    opacity: 0.85,
  },
  itemRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  checkboxSlot: { paddingTop: 2 },
  itemBody: { flex: 1 },
  itemHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: "#0F172A" },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeOpen: { backgroundColor: "#FEF3C7" },
  badgePartial: { backgroundColor: "#DBEAFE" },
  badgeSettled: { backgroundColor: "#D1FAE5" },
  statusBadgeText: { fontSize: 10, fontWeight: "800" },
  badgeTextOpen: { color: "#B45309" },
  badgeTextPartial: { color: "#1D4ED8" },
  badgeTextSettled: { color: "#047857" },
  itemDate: { fontSize: 12, color: "#64748B", marginTop: 4 },
  amountsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 8,
  },
  amountMeta: { fontSize: 12, color: "#475569" },
  amountMetaBold: { fontWeight: "700", color: "#0F172A" },
  remainingText: { fontWeight: "800", color: "#0F766E" },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#CBD5E1",
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bottomBarCount: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  bottomBarTotal: { fontSize: 12, color: "#0F766E", fontWeight: "600" },
  settleCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#0F766E",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  settleCtaText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  emptyState: {
    alignItems: "center",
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
  settleModalCard: { maxHeight: "88%" },
  settleScroll: { paddingBottom: 16 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    marginBottom: 6,
    marginTop: 12,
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
  allocRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  allocInfo: { flex: 1 },
  allocTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  allocMax: { fontSize: 12, color: "#64748B", marginTop: 2 },
  allocError: { fontSize: 11, color: "#B91C1C", marginTop: 2 },
  allocInput: {
    width: 105,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  allocInputError: { borderColor: "#DC2626" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#F0FDFA",
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  totalLabel: { fontSize: 14, fontWeight: "700", color: "#134E4A" },
  totalValue: { fontSize: 18, fontWeight: "800", color: "#0F766E" },
  pickerRow: { flexDirection: "row", gap: 10 },
  pickerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#99F6E4",
    backgroundColor: "#F0FDFA",
    borderRadius: 10,
    paddingVertical: 10,
  },
  pickerBtnText: { fontSize: 13, fontWeight: "700", color: "#0F766E" },
  pickedPreviewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
    padding: 8,
    borderRadius: 10,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  pickedImage: { width: 52, height: 52, borderRadius: 8 },
  pickedInfo: { flex: 1 },
  pickedName: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  pickedMeta: { fontSize: 11, color: "#64748B", marginTop: 2 },
  primaryButton: {
    backgroundColor: "#0F766E",
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 20,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  buttonDisabled: { opacity: 0.55 },
});
