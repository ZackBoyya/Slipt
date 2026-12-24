import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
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
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  createItem,
  createSettlement,
  DebtItem,
  deleteFriend,
  deleteItem,
  Friend,
  getFriend,
  listItems,
  registerReceipt,
  updateFriend,
  updateItem,
  uploadReceiptBase64,
  uploadReceiptToTarget,
} from "../../src/api/client";
import {
  ReceiptProofModal,
  ReceiptProofPayload,
} from "../../src/components/ReceiptProofModal";
import { useAppTheme } from "../../src/theme/ThemeContext";
import {
  centsToMyrInput,
  formatMyrFromCents,
  formatShortDate,
  parseMyrInputToCents,
} from "../../src/utils/currency";
import { formatFriendSummaryText } from "../../src/utils/summary";

type FilterMode = "all" | "unsettled" | "settled";

interface PickedReceipt {
  uri: string;
  filename: string;
  mimeType: string;
  fileSize?: number;
  base64?: string | null;
}

export default function FriendLedgerScreen() {
  const router = useRouter();
  const { colors, defaultCurrency } = useAppTheme();
  const params = useLocalSearchParams<{ id: string; name?: string }>();
  const friendId = Array.isArray(params.id) ? params.id[0] : params.id;

  const [friend, setFriend] = useState<Friend | null>(null);
  const [items, setItems] = useState<DebtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  // Edit Friend modal state
  const [editFriendOpen, setEditFriendOpen] = useState(false);
  const [friendNameInput, setFriendNameInput] = useState("");
  const [friendPhoneInput, setFriendPhoneInput] = useState("");
  const [friendEmailInput, setFriendEmailInput] = useState("");
  const [savingFriend, setSavingFriend] = useState(false);

  // Add / Edit Borrowed Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DebtItem | null>(null);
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
  const [selectedProof, setSelectedProof] =
    useState<ReceiptProofPayload | null>(null);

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

  const unsettledItems = useMemo(
    () => items.filter((item) => item.status !== "settled"),
    [items]
  );

  const allUnsettledSelected =
    unsettledItems.length > 0 &&
    unsettledItems.every((item) => selectedIds.has(item.id));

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
        errors[item.id] = "Enter a valid amount (e.g. 12.50)";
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

  function openEditFriendModal() {
    if (!friend) {
      return;
    }
    setFriendNameInput(friend.name);
    setFriendPhoneInput(friend.phone ?? "");
    setFriendEmailInput(friend.email ?? "");
    setEditFriendOpen(true);
  }

  async function handleSaveFriend() {
    if (!friendId) {
      return;
    }
    const trimmed = friendNameInput.trim();
    if (!trimmed) {
      Alert.alert("Name required", "Friend name cannot be empty.");
      return;
    }
    setSavingFriend(true);
    try {
      const updated = await updateFriend(friendId, {
        name: trimmed,
        phone: friendPhoneInput.trim() || null,
        email: friendEmailInput.trim() || null,
      });
      setFriend(updated);
      setEditFriendOpen(false);
    } catch (err) {
      Alert.alert(
        "Update failed",
        err instanceof Error ? err.message : "Could not update friend"
      );
    } finally {
      setSavingFriend(false);
    }
  }

  function confirmDeleteFriend() {
    if (!friendId) {
      return;
    }
    Alert.alert(
      "Delete Friend",
      `Delete ${friend?.name || "this friend"} and all their items and settlements?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await deleteFriend(friendId);
                router.back();
              } catch (err) {
                Alert.alert(
                  "Delete failed",
                  err instanceof Error
                    ? err.message
                    : "Could not delete friend"
                );
              }
            })();
          },
        },
      ]
    );
  }

  function openAddItemModal() {
    setEditingItem(null);
    setItemTitle("");
    setItemAmount("");
    setItemNote("");
    setItemModalOpen(true);
  }

  function openEditItemModal(item: DebtItem) {
    setEditingItem(item);
    setItemTitle(item.title);
    setItemAmount(centsToMyrInput(item.amount_cents));
    setItemNote(item.note ?? "");
    setItemModalOpen(true);
  }

  function confirmDeleteItem(item: DebtItem) {
    const extraWarning =
      item.allocated_cents > 0
        ? " Linked settlement allocations for this item will also be adjusted."
        : "";
    Alert.alert("Delete Item", `Delete "${item.title}"?${extraWarning}`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await deleteItem(item.id);
              await loadLedger(true);
            } catch (err) {
              Alert.alert(
                "Delete failed",
                err instanceof Error ? err.message : "Could not delete item"
              );
            }
          })();
        },
      },
    ]);
  }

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

  async function handleSaveItem() {
    const trimmedTitle = itemTitle.trim();
    if (!trimmedTitle) {
      Alert.alert("Title required", "Enter what was borrowed.");
      return;
    }
    const parsedCents = parseMyrInputToCents(itemAmount);
    if (parsedCents === null) {
      Alert.alert(
        "Invalid amount",
        "Enter a positive amount with up to 2 decimal places (e.g. 18.50)."
      );
      return;
    }
    if (!friendId) {
      return;
    }

    setSavingItem(true);
    try {
      if (editingItem) {
        await updateItem(editingItem.id, {
          title: trimmedTitle,
          amount_cents: parsedCents,
          note: itemNote.trim() || null,
        });
      } else {
        await createItem({
          friend_id: friendId,
          title: trimmedTitle,
          amount_cents: parsedCents,
          note: itemNote.trim() || undefined,
          currency: defaultCurrency,
        });
      }
      setItemModalOpen(false);
      setEditingItem(null);
      setItemTitle("");
      setItemAmount("");
      setItemNote("");
      await loadLedger(true);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to save borrowed item";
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
      base64: asset.base64 ?? null,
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
      quality: 0.75,
      base64: true,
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
      quality: 0.75,
      base64: true,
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
        "Please make sure every selected item has a valid allocation."
      );
      return;
    }

    setSettling(true);
    try {
      let receiptId: string | null = null;

      if (pickedReceipt) {
        const registered = await registerReceipt({
          friend_id: friendId,
          original_filename: pickedReceipt.filename,
          mime_type: pickedReceipt.mimeType,
          size_bytes: pickedReceipt.fileSize,
        });
        receiptId = registered.receipt.id;

        if (pickedReceipt.base64) {
          await uploadReceiptBase64(registered.receipt.id, pickedReceipt.base64);
        } else {
          const uploaded = await uploadReceiptToTarget(
            pickedReceipt.uri,
            registered.upload_target
          );
          if (!uploaded) {
            throw new Error(
              "Receipt image upload failed. Please try picking the photo again."
            );
          }
        }
      }

      const targetCurrency = selectedItems[0]?.currency || defaultCurrency;

      await createSettlement({
        friend_id: friendId,
        receipt_id: receiptId,
        currency: targetCurrency,
        paid_amount_cents: settlementPreview.totalCents,
        note: settlementNote.trim() || null,
        allocations: settlementPreview.allocations,
      });

      setSettleOpen(false);
      setSelectedIds(new Set());
      setPickedReceipt(null);
      await loadLedger(true);

      Alert.alert(
        "Settlement recorded",
        `Checked off ${formatMyrFromCents(
          settlementPreview.totalCents,
          targetCurrency
        )}.`
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to record settlement";
      Alert.alert("Settlement failed", message);
    } finally {
      setSettling(false);
    }
  }

  const displayName =
    friend?.name ||
    (Array.isArray(params.name) ? params.name[0] : params.name) ||
    "Friend Ledger";

  function handleToggleSelectAll() {
    if (allUnsettledSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(unsettledItems.map((item) => item.id)));
    }
  }

  async function handleShareSummary() {
    try {
      const message = formatFriendSummaryText(
        displayName,
        items,
        defaultCurrency
      );
      await Share.share({
        title: `Slipt Summary — ${displayName}`,
        message,
      });
    } catch (err) {
      Alert.alert(
        "Could not share summary",
        err instanceof Error ? err.message : "Unable to open share sheet"
      );
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Stack.Screen
        options={{
          title: displayName,
          headerRight: () => (
            <View style={styles.headerActions}>
              <Pressable
                hitSlop={8}
                onPress={openEditFriendModal}
                style={styles.headerIconBtn}
              >
                <Ionicons
                  name="create-outline"
                  size={20}
                  color={colors.primary}
                />
              </Pressable>
              <Pressable
                hitSlop={8}
                onPress={confirmDeleteFriend}
                style={styles.headerIconBtn}
              >
                <Ionicons
                  name="trash-outline"
                  size={20}
                  color={colors.danger}
                />
              </Pressable>
            </View>
          ),
        }}
      />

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
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: colors.heroBg,
                  borderColor: colors.heroBorder,
                },
              ]}
            >
              <Text style={[styles.summaryLabel, { color: colors.heroMuted }]}>
                Open Balance
              </Text>
              <Text style={[styles.summaryAmount, { color: colors.heroText }]}>
                {formatMyrFromCents(friend?.open_cents ?? 0, defaultCurrency)}
              </Text>
              <Text style={[styles.summaryMeta, { color: colors.heroMuted }]}>
                Tap open or partial items below to settle together with a
                receipt.
              </Text>
              <View style={styles.heroActionsRow}>
                <Pressable
                  style={[
                    styles.heroActionBtn,
                    { backgroundColor: colors.heroBtnBg },
                  ]}
                  onPress={openAddItemModal}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={18}
                    color={colors.heroBtnText}
                  />
                  <Text
                    style={[
                      styles.heroActionBtnText,
                      { color: colors.heroBtnText },
                    ]}
                  >
                    Add Item
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.heroSecondaryBtn,
                    { borderColor: colors.heroDivider },
                  ]}
                  onPress={() => void handleShareSummary()}
                >
                  <Ionicons
                    name="share-social-outline"
                    size={17}
                    color={colors.heroText}
                  />
                  <Text
                    style={[
                      styles.heroSecondaryBtnText,
                      { color: colors.heroText },
                    ]}
                  >
                    Share Summary
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.filterHeaderRow}>
              <View style={styles.filterRow}>
                {(["all", "unsettled", "settled"] as FilterMode[]).map(
                  (mode) => {
                    const active = filterMode === mode;
                    return (
                      <Pressable
                        key={mode}
                        style={[
                          styles.filterPill,
                          {
                            backgroundColor: active
                              ? colors.primary
                              : colors.cardAlt,
                          },
                        ]}
                        onPress={() => setFilterMode(mode)}
                      >
                        <Text
                          style={[
                            styles.filterPillText,
                            { color: active ? "#FFFFFF" : colors.textMuted },
                          ]}
                        >
                          {mode === "all"
                            ? "All"
                            : mode === "unsettled"
                              ? "Unsettled"
                              : "Settled"}
                        </Text>
                      </Pressable>
                    );
                  }
                )}
              </View>

              {unsettledItems.length > 0 ? (
                <Pressable
                  style={[
                    styles.selectAllPill,
                    {
                      backgroundColor: allUnsettledSelected
                        ? colors.primarySoft
                        : colors.card,
                      borderColor: allUnsettledSelected
                        ? colors.primary
                        : colors.border,
                    },
                  ]}
                  onPress={handleToggleSelectAll}
                >
                  <Ionicons
                    name={
                      allUnsettledSelected ? "close-outline" : "checkbox-outline"
                    }
                    size={15}
                    color={colors.primaryText}
                  />
                  <Text
                    style={[
                      styles.selectAllText,
                      { color: colors.primaryText },
                    ]}
                  >
                    {allUnsettledSelected ? "Clear" : "Select All"}
                  </Text>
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
        renderItem={({ item }) => {
          const isSelected = selectedIds.has(item.id);
          const isSettled = item.status === "settled";
          return (
            <Pressable
              style={[
                styles.itemCard,
                {
                  backgroundColor: isSelected
                    ? colors.primarySoft
                    : colors.card,
                  borderColor: isSelected ? colors.primary : colors.border,
                },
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
                      color={colors.success}
                    />
                  ) : (
                    <Ionicons
                      name={isSelected ? "checkbox" : "square-outline"}
                      size={24}
                      color={isSelected ? colors.primary : colors.textSubtle}
                    />
                  )}
                </View>

                <View style={styles.itemBody}>
                  <View style={styles.itemHeaderRow}>
                    <Text
                      style={[styles.itemTitle, { color: colors.text }]}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor:
                            item.status === "settled"
                              ? colors.successSoft
                              : item.status === "partial"
                                ? colors.infoBg
                                : colors.warningBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          {
                            color:
                              item.status === "settled"
                                ? colors.success
                                : item.status === "partial"
                                  ? colors.infoText
                                  : colors.warningText,
                          },
                        ]}
                      >
                        {item.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.itemDate, { color: colors.textMuted }]}>
                    Borrowed {formatShortDate(item.borrowed_at)}
                    {item.note ? ` · ${item.note}` : ""}
                  </Text>

                  <View style={styles.bottomItemMeta}>
                    <Text
                      style={[
                        styles.itemAmount,
                        {
                          color:
                            item.status === "settled"
                              ? colors.success
                              : colors.primaryText,
                        },
                      ]}
                    >
                      {formatMyrFromCents(item.amount_cents, item.currency)}
                    </Text>

                    <View style={styles.itemActions}>
                      <Pressable
                        hitSlop={6}
                        accessibilityLabel={`Edit ${item.title}`}
                        style={[
                          styles.smallIconBtn,
                          { backgroundColor: colors.cardAlt },
                        ]}
                        onPress={() => openEditItemModal(item)}
                      >
                        <Ionicons
                          name="create-outline"
                          size={15}
                          color={colors.primary}
                        />
                      </Pressable>
                      <Pressable
                        hitSlop={6}
                        accessibilityLabel={`Delete ${item.title}`}
                        style={[
                          styles.smallIconBtn,
                          { backgroundColor: colors.dangerSoft },
                        ]}
                        onPress={() => confirmDeleteItem(item)}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={15}
                          color={colors.danger}
                        />
                      </Pressable>
                    </View>
                  </View>

                  {item.receipts.length > 0 ? (
                    <View
                      style={[
                        styles.receiptRow,
                        { borderTopColor: colors.border },
                      ]}
                    >
                      {item.receipts.map((proof) => (
                        <Pressable
                          key={`${proof.settlement_id}-${proof.receipt_id ?? "none"}`}
                          style={[
                            styles.receiptChip,
                            {
                              backgroundColor: colors.primarySoft,
                              borderColor: colors.primaryBorder,
                            },
                          ]}
                          onPress={() =>
                            setSelectedProof({
                              itemTitle: item.title,
                              friendName: displayName,
                              currency: item.currency,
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
                            size={13}
                            color={colors.primaryText}
                          />
                          <Text
                            style={[
                              styles.receiptChipText,
                              { color: colors.primaryText },
                            ]}
                            numberOfLines={1}
                          >
                            {proof.original_filename
                              ? `Receipt: ${proof.original_filename}`
                              : `Paid ${formatMyrFromCents(
                                  proof.allocated_cents,
                                  item.currency
                                )}`}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Loading ledger...
              </Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons
                name="list-outline"
                size={44}
                color={colors.textSubtle}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No items here
              </Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Add a borrowed item to start tracking balances with{" "}
                {displayName}.
              </Text>
            </View>
          )
        }
      />

      {selectedItems.length > 0 ? (
        <View
          style={[
            styles.bottomBar,
            { backgroundColor: colors.card, borderTopColor: colors.border },
          ]}
        >
          <View>
            <Text style={[styles.bottomBarCount, { color: colors.text }]}>
              {selectedItems.length} selected
            </Text>
            <Text
              style={[styles.bottomBarTotal, { color: colors.primaryText }]}
            >
              {formatMyrFromCents(
                selectedItems.reduce((sum, i) => sum + i.remaining_cents, 0),
                selectedItems[0]?.currency || defaultCurrency
              )}{" "}
              remaining
            </Text>
          </View>
          <Pressable
            style={[styles.settleCta, { backgroundColor: colors.primary }]}
            onPress={openSettleModal}
          >
            <Ionicons name="receipt-outline" size={18} color="#FFFFFF" />
            <Text style={styles.settleCtaText}>Settle with Receipt</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Edit Friend Modal */}
      <Modal
        visible={editFriendOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setEditFriendOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Edit Friend
              </Text>
              <Pressable onPress={() => setEditFriendOpen(false)}>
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
              value={friendNameInput}
              onChangeText={setFriendNameInput}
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
              keyboardType="phone-pad"
              value={friendPhoneInput}
              onChangeText={setFriendPhoneInput}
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
              keyboardType="email-address"
              autoCapitalize="none"
              value={friendEmailInput}
              onChangeText={setFriendEmailInput}
            />

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: colors.primary },
                savingFriend && styles.buttonDisabled,
              ]}
              onPress={() => void handleSaveFriend()}
              disabled={savingFriend}
            >
              {savingFriend ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>Update Friend</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Edit Borrowed Item Modal */}
      <Modal
        visible={itemModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setItemModalOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {editingItem ? "Edit Borrowed Item" : "Add Borrowed Item"}
              </Text>
              <Pressable onPress={() => setItemModalOpen(false)}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Title *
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
              placeholder="e.g. Nasi Lemak lunch"
              placeholderTextColor={colors.textSubtle}
              value={itemTitle}
              onChangeText={setItemTitle}
              autoFocus
            />

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Amount ({editingItem?.currency || defaultCurrency}) *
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
              placeholder="e.g. 18.50"
              placeholderTextColor={colors.textSubtle}
              keyboardType="decimal-pad"
              value={itemAmount}
              onChangeText={setItemAmount}
            />
            {editingItem && editingItem.allocated_cents > 0 ? (
              <Text style={[styles.helperText, { color: colors.textMuted }]}>
                Minimum allowed:{" "}
                {formatMyrFromCents(
                  editingItem.allocated_cents,
                  editingItem.currency
                )}{" "}
                (already paid)
              </Text>
            ) : null}

            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
              Note (optional)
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
              placeholder="e.g. Paid via DuitNow"
              placeholderTextColor={colors.textSubtle}
              value={itemNote}
              onChangeText={setItemNote}
            />

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: colors.primary },
                savingItem && styles.buttonDisabled,
              ]}
              onPress={() => void handleSaveItem()}
              disabled={savingItem}
            >
              {savingItem ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryButtonText}>
                  {editingItem ? "Update Item" : "Save Item"}
                </Text>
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
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.modalCard,
              styles.settleModalCard,
              { backgroundColor: colors.card },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Settle with Receipt
              </Text>
              <Pressable onPress={() => setSettleOpen(false)}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.settleScroll}>
              <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                Allocations ({selectedItems[0]?.currency || defaultCurrency})
              </Text>
              {selectedItems.map((item) => {
                const fieldError = settlementPreview.errors[item.id];
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.allocRow,
                      { borderBottomColor: colors.border },
                    ]}
                  >
                    <View style={styles.allocInfo}>
                      <Text style={[styles.allocTitle, { color: colors.text }]}>
                        {item.title}
                      </Text>
                      <Text
                        style={[styles.allocMax, { color: colors.textMuted }]}
                      >
                        Remaining:{" "}
                        {formatMyrFromCents(item.remaining_cents, item.currency)}
                      </Text>
                      {fieldError ? (
                        <Text
                          style={[styles.allocError, { color: colors.danger }]}
                        >
                          {fieldError}
                        </Text>
                      ) : null}
                    </View>
                    <TextInput
                      style={[
                        styles.allocInput,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: fieldError
                            ? colors.danger
                            : colors.border,
                          color: colors.text,
                        },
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

              <View
                style={[
                  styles.totalRow,
                  { backgroundColor: colors.primarySoft },
                ]}
              >
                <Text style={[styles.totalLabel, { color: colors.text }]}>
                  Total Payment
                </Text>
                <Text
                  style={[styles.totalValue, { color: colors.primaryText }]}
                >
                  {formatMyrFromCents(
                    settlementPreview.totalCents,
                    selectedItems[0]?.currency || defaultCurrency
                  )}
                </Text>
              </View>

              <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                Receipt Proof (Optional)
              </Text>
              <View style={styles.pickerRow}>
                <Pressable
                  style={[
                    styles.pickerBtn,
                    {
                      borderColor: colors.primaryBorder,
                      backgroundColor: colors.primarySoft,
                    },
                  ]}
                  onPress={() => void pickReceiptFromLibrary()}
                >
                  <Ionicons
                    name="images-outline"
                    size={18}
                    color={colors.primary}
                  />
                  <Text
                    style={[styles.pickerBtnText, { color: colors.primaryText }]}
                  >
                    Choose Photo
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.pickerBtn,
                    {
                      borderColor: colors.primaryBorder,
                      backgroundColor: colors.primarySoft,
                    },
                  ]}
                  onPress={() => void captureReceiptWithCamera()}
                >
                  <Ionicons
                    name="camera-outline"
                    size={18}
                    color={colors.primary}
                  />
                  <Text
                    style={[styles.pickerBtnText, { color: colors.primaryText }]}
                  >
                    Take Photo
                  </Text>
                </Pressable>
              </View>

              {pickedReceipt ? (
                <View
                  style={[
                    styles.pickedPreviewCard,
                    {
                      backgroundColor: colors.cardAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Image
                    source={{ uri: pickedReceipt.uri }}
                    style={styles.pickedImage}
                    resizeMode="cover"
                  />
                  <View style={styles.pickedInfo}>
                    <Text
                      style={[styles.pickedName, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {pickedReceipt.filename}
                    </Text>
                    <Text
                      style={[styles.pickedMeta, { color: colors.textMuted }]}
                    >
                      {pickedReceipt.mimeType}
                    </Text>
                  </View>
                  <Pressable onPress={() => setPickedReceipt(null)}>
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={colors.danger}
                    />
                  </Pressable>
                </View>
              ) : null}

              <Text style={[styles.inputLabel, { color: colors.textMuted }]}>
                Settlement Note (optional)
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
                placeholder="e.g. DuitNow ref #842109"
                placeholderTextColor={colors.textSubtle}
                value={settlementNote}
                onChangeText={setSettlementNote}
              />

              <Pressable
                style={[
                  styles.primaryButton,
                  { backgroundColor: colors.primary },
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
                    {formatMyrFromCents(
                      settlementPreview.totalCents,
                      selectedItems[0]?.currency || defaultCurrency
                    )}
                    )
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <ReceiptProofModal
        payload={selectedProof}
        onClose={() => setSelectedProof(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerIconBtn: { padding: 6 },
  listContent: { padding: 16, paddingBottom: 36 },
  listContentWithBar: { paddingBottom: 110 },
  headerBlock: { marginBottom: 12 },
  summaryCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    marginBottom: 14,
  },
  summaryLabel: { fontSize: 13, fontWeight: "600" },
  summaryAmount: {
    fontSize: 30,
    fontWeight: "800",
    marginTop: 4,
  },
  summaryMeta: { fontSize: 13, marginTop: 6 },
  heroActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  heroActionBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  heroActionBtnText: { fontWeight: "700", fontSize: 13 },
  heroSecondaryBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  heroSecondaryBtnText: { fontWeight: "700", fontSize: 13 },
  filterHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  filterRow: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterPillText: { fontSize: 12, fontWeight: "600" },
  selectAllPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  selectAllText: { fontSize: 12, fontWeight: "700" },
  receiptRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  receiptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    maxWidth: "100%",
  },
  receiptChipText: { fontSize: 11, fontWeight: "600" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 6,
  },
  errorText: { fontSize: 13, flex: 1 },
  itemCard: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
  },
  itemCardSettled: {
    opacity: 0.9,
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
  itemTitle: { flex: 1, fontSize: 15, fontWeight: "700" },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusBadgeText: { fontSize: 10, fontWeight: "800" },
  itemDate: { fontSize: 12, marginTop: 4 },
  bottomItemMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 8,
  },
  itemAmount: { fontSize: 15, fontWeight: "800" },
  itemActions: { flexDirection: "row", gap: 6 },
  smallIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bottomBarCount: { fontSize: 13, fontWeight: "700" },
  bottomBarTotal: { fontSize: 12, fontWeight: "600" },
  settleCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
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
  settleModalCard: { maxHeight: "88%" },
  settleScroll: { paddingBottom: 16 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
    marginTop: 12,
  },
  helperText: { fontSize: 12, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  allocRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  allocInfo: { flex: 1 },
  allocTitle: { fontSize: 14, fontWeight: "700" },
  allocMax: { fontSize: 12, marginTop: 2 },
  allocError: { fontSize: 11, marginTop: 2 },
  allocInput: {
    width: 105,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
  },
  totalLabel: { fontSize: 14, fontWeight: "700" },
  totalValue: { fontSize: 18, fontWeight: "800" },
  pickerRow: { flexDirection: "row", gap: 10 },
  pickerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
  },
  pickerBtnText: { fontSize: 13, fontWeight: "700" },
  pickedPreviewCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 10,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  pickedImage: { width: 52, height: 52, borderRadius: 8 },
  pickedInfo: { flex: 1 },
  pickedName: { fontSize: 13, fontWeight: "700" },
  pickedMeta: { fontSize: 11, marginTop: 2 },
  primaryButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 20,
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  buttonDisabled: { opacity: 0.55 },
});
