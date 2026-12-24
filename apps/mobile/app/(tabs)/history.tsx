import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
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
import { DebtItem, LinkedReceipt, listItems } from "../../src/api/client";
import { useAppTheme } from "../../src/theme/ThemeContext";
import { formatMyrFromCents, formatShortDate } from "../../src/utils/currency";

interface ViewerPayload {
  itemTitle: string;
  friendName: string;
  currency: string;
  receipt: LinkedReceipt;
}

type DateFilterPreset =
  | "all"
  | "today"
  | "7days"
  | "this_month"
  | "last_month"
  | "custom";

const DATE_PRESETS: Array<{ key: DateFilterPreset; label: string }> = [
  { key: "all", label: "All" },
  { key: "today", label: "Today" },
  { key: "7days", label: "7 Days" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "custom", label: "Custom" },
];

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function endOfDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999
  );
}

function formatPickerDate(date: Date | null): string {
  if (!date) {
    return "Select date";
  }
  return date.toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function HistoryScreen() {
  const { colors, isDark, defaultCurrency } = useAppTheme();

  const [items, setItems] = useState<DebtItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [datePreset, setDatePreset] = useState<DateFilterPreset>("all");
  const [fromDate, setFromDate] = useState<Date | null>(null);
  const [toDate, setToDate] = useState<Date | null>(null);
  const [activePicker, setActivePicker] = useState<"from" | "to" | null>(null);

  const [selectedReceipt, setSelectedReceipt] = useState<ViewerPayload | null>(
    null
  );
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState(false);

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

  const filteredItems = useMemo(() => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const sevenDaysAgo = new Date(
      todayStart.getTime() - 6 * 24 * 60 * 60 * 1000
    );
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(
      now.getFullYear(),
      now.getMonth(),
      0,
      23,
      59,
      59,
      999
    );
    const customFrom =
      datePreset === "custom" && fromDate ? startOfDay(fromDate) : null;
    const customTo =
      datePreset === "custom" && toDate ? endOfDay(toDate) : null;
    const q = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (q) {
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchFriend = item.friend_name.toLowerCase().includes(q);
        if (!matchTitle && !matchFriend) {
          return false;
        }
      }

      if (datePreset === "all") {
        return true;
      }

      const settledDate = new Date(item.settled_at || item.updated_at);
      if (Number.isNaN(settledDate.getTime())) {
        return false;
      }

      switch (datePreset) {
        case "today":
          return settledDate >= todayStart;
        case "7days":
          return settledDate >= sevenDaysAgo;
        case "this_month":
          return settledDate >= thisMonthStart;
        case "last_month":
          return settledDate >= lastMonthStart && settledDate <= lastMonthEnd;
        case "custom":
          if (customFrom && settledDate < customFrom) {
            return false;
          }
          if (customTo && settledDate > customTo) {
            return false;
          }
          return true;
        default:
          return true;
      }
    });
  }, [items, datePreset, fromDate, toDate, searchQuery]);

  const totalSettledCents = useMemo(
    () => filteredItems.reduce((sum, item) => sum + item.amount_cents, 0),
    [filteredItems]
  );

  function handlePickerChange(
    event: DateTimePickerEvent,
    selectedDate?: Date
  ) {
    if (Platform.OS === "android") {
      const target = activePicker;
      setActivePicker(null);
      if (event.type === "set" && selectedDate && target) {
        if (target === "from") {
          setFromDate(selectedDate);
        } else {
          setToDate(selectedDate);
        }
      }
      return;
    }

    if (selectedDate && activePicker) {
      if (activePicker === "from") {
        setFromDate(selectedDate);
      } else {
        setToDate(selectedDate);
      }
    }
  }

  function openProofModal(payload: ViewerPayload) {
    setImageError(false);
    setImageLoading(Boolean(payload.receipt.preview_url));
    setSelectedReceipt(payload);
  }

  const pickerValue =
    activePicker === "from"
      ? (fromDate ?? toDate ?? new Date())
      : (toDate ?? fromDate ?? new Date());

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadSettledItems(true)}
            tintColor={colors.primary}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <View
              style={[
                styles.summaryCard,
                {
                  backgroundColor: colors.successSoft,
                  borderColor: colors.successBorder,
                },
              ]}
            >
              <Text style={[styles.summaryLabel, { color: colors.success }]}>
                Total Settled ({defaultCurrency})
              </Text>
              <Text
                style={[styles.summaryAmount, { color: colors.successText }]}
              >
                {formatMyrFromCents(totalSettledCents, defaultCurrency)}
              </Text>
              <Text style={[styles.summaryMeta, { color: colors.success }]}>
                {filteredItems.length} checked-off{" "}
                {filteredItems.length === 1 ? "item" : "items"}
                {datePreset !== "all" ? " in selected period" : " total"}
              </Text>
            </View>

            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Ionicons
                name="search-outline"
                size={18}
                color={colors.textSubtle}
              />
              <TextInput
                style={[styles.searchInput, { color: colors.text }]}
                placeholder="Search settled items or friend..."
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

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.datePillRow}
            >
              {DATE_PRESETS.map((preset) => {
                const active = datePreset === preset.key;
                return (
                  <Pressable
                    key={preset.key}
                    style={[
                      styles.datePill,
                      {
                        backgroundColor: active
                          ? colors.primary
                          : colors.cardAlt,
                      },
                    ]}
                    onPress={() => setDatePreset(preset.key)}
                  >
                    <Text
                      style={[
                        styles.datePillText,
                        { color: active ? colors.onPrimary : colors.textMuted },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {datePreset === "custom" ? (
              <View
                style={[
                  styles.customDateBox,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.customDateRow}>
                  <View style={styles.customDateCol}>
                    <Text
                      style={[
                        styles.customDateLabel,
                        { color: colors.textMuted },
                      ]}
                    >
                      From
                    </Text>
                    <Pressable
                      style={[
                        styles.datePickerBtn,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: fromDate
                            ? colors.primary
                            : colors.border,
                        },
                      ]}
                      onPress={() => setActivePicker("from")}
                    >
                      <Ionicons
                        name="calendar-outline"
                        size={16}
                        color={
                          fromDate ? colors.primaryText : colors.textSubtle
                        }
                      />
                      <Text
                        style={[
                          styles.datePickerBtnText,
                          {
                            color: fromDate ? colors.text : colors.textSubtle,
                          },
                        ]}
                      >
                        {formatPickerDate(fromDate)}
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.customDateCol}>
                    <Text
                      style={[
                        styles.customDateLabel,
                        { color: colors.textMuted },
                      ]}
                    >
                      To
                    </Text>
                    <Pressable
                      style={[
                        styles.datePickerBtn,
                        {
                          backgroundColor: colors.inputBg,
                          borderColor: toDate ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setActivePicker("to")}
                    >
                      <Ionicons
                        name="calendar-outline"
                        size={16}
                        color={toDate ? colors.primaryText : colors.textSubtle}
                      />
                      <Text
                        style={[
                          styles.datePickerBtnText,
                          { color: toDate ? colors.text : colors.textSubtle },
                        ]}
                      >
                        {formatPickerDate(toDate)}
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {fromDate || toDate ? (
                  <Pressable
                    style={styles.resetDatesBtn}
                    onPress={() => {
                      setFromDate(null);
                      setToDate(null);
                    }}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={14}
                      color={colors.primaryText}
                    />
                    <Text
                      style={[
                        styles.resetDatesText,
                        { color: colors.primaryText },
                      ]}
                    >
                      Reset dates
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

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
          <View
            style={[
              styles.itemCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.itemTopRow}>
              <View style={styles.itemHeading}>
                <Text style={[styles.itemTitle, { color: colors.text }]}>
                  {item.title}
                </Text>
                <Text style={[styles.itemMeta, { color: colors.textMuted }]}>
                  {item.friend_name} · Settled{" "}
                  {formatShortDate(item.settled_at)}
                </Text>
              </View>
              <View style={styles.amountCol}>
                <Text style={[styles.amountText, { color: colors.text }]}>
                  {formatMyrFromCents(item.amount_cents, item.currency)}
                </Text>
                <View
                  style={[
                    styles.settledBadge,
                    { backgroundColor: colors.successSoft },
                  ]}
                >
                  <Ionicons
                    name="checkmark-circle"
                    size={13}
                    color={colors.success}
                  />
                  <Text
                    style={[
                      styles.settledBadgeText,
                      { color: colors.success },
                    ]}
                  >
                    SETTLED
                  </Text>
                </View>
              </View>
            </View>

            {item.receipts.length > 0 ? (
              <View
                style={[styles.receiptRow, { borderTopColor: colors.border }]}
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
                      openProofModal({
                        itemTitle: item.title,
                        friendName: item.friend_name,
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
                      size={14}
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
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Loading settled items...
              </Text>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons
                name="receipt-outline"
                size={44}
                color={colors.textSubtle}
              />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {datePreset !== "all" || searchQuery.trim().length > 0
                  ? "No matching settlements"
                  : "No settled items yet"}
              </Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                {datePreset !== "all" || searchQuery.trim().length > 0
                  ? "Try clearing the search or picking a wider date range."
                  : "Open a friend ledger, select items, attach a receipt, and check them off."}
              </Text>
            </View>
          )
        }
      />

      {/* Native Android Date Picker */}
      {Platform.OS === "android" && activePicker !== null ? (
        <DateTimePicker
          value={pickerValue}
          mode="date"
          display="default"
          maximumDate={activePicker === "from" && toDate ? toDate : undefined}
          minimumDate={activePicker === "to" && fromDate ? fromDate : undefined}
          onChange={handlePickerChange}
        />
      ) : null}

      {/* iOS Calendar Picker Modal */}
      {Platform.OS === "ios" ? (
        <Modal
          visible={activePicker !== null}
          transparent
          animationType="slide"
          onRequestClose={() => setActivePicker(null)}
        >
          <View
            style={[styles.pickerBackdrop, { backgroundColor: colors.overlay }]}
          >
            <View
              style={[styles.pickerCard, { backgroundColor: colors.card }]}
            >
              <View
                style={[
                  styles.modalHeader,
                  { borderBottomColor: colors.border },
                ]}
              >
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  {activePicker === "from" ? "From Date" : "To Date"}
                </Text>
                <Pressable onPress={() => setActivePicker(null)}>
                  <Text
                    style={[
                      styles.pickerDoneText,
                      { color: colors.primaryText },
                    ]}
                  >
                    Done
                  </Text>
                </Pressable>
              </View>
              {activePicker !== null ? (
                <DateTimePicker
                  value={pickerValue}
                  mode="date"
                  display="inline"
                  themeVariant={isDark ? "dark" : "light"}
                  maximumDate={
                    activePicker === "from" && toDate ? toDate : undefined
                  }
                  minimumDate={
                    activePicker === "to" && fromDate ? fromDate : undefined
                  }
                  onChange={handlePickerChange}
                />
              ) : null}
            </View>
          </View>
        </Modal>
      ) : null}

      {/* Settlement Proof Modal */}
      <Modal
        visible={selectedReceipt !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedReceipt(null)}
      >
        <View
          style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View
              style={[styles.modalHeader, { borderBottomColor: colors.border }]}
            >
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Settlement Proof
              </Text>
              <Pressable onPress={() => setSelectedReceipt(null)}>
                <Ionicons name="close" size={24} color={colors.textMuted} />
              </Pressable>
            </View>

            {selectedReceipt ? (
              <ScrollView contentContainerStyle={styles.modalBody}>
                <Text style={[styles.proofTitle, { color: colors.text }]}>
                  {selectedReceipt.itemTitle}
                </Text>
                <Text
                  style={[styles.proofSubtitle, { color: colors.textMuted }]}
                >
                  {selectedReceipt.friendName} ·{" "}
                  {formatMyrFromCents(
                    selectedReceipt.receipt.allocated_cents,
                    selectedReceipt.currency
                  )}{" "}
                  · {formatShortDate(selectedReceipt.receipt.settled_at)}
                </Text>

                {selectedReceipt.receipt.preview_url && !imageError ? (
                  <View
                    style={[
                      styles.imageFrame,
                      { backgroundColor: colors.cardAlt },
                    ]}
                  >
                    <Image
                      source={{ uri: selectedReceipt.receipt.preview_url }}
                      style={styles.receiptImage}
                      resizeMode="contain"
                      onLoadStart={() => {
                        setImageLoading(true);
                        setImageError(false);
                      }}
                      onLoadEnd={() => setImageLoading(false)}
                      onError={() => {
                        setImageLoading(false);
                        setImageError(true);
                      }}
                    />
                    {imageLoading ? (
                      <View style={styles.imageLoadingOverlay}>
                        <ActivityIndicator
                          size="large"
                          color={colors.primary}
                        />
                        <Text
                          style={[
                            styles.loadingHint,
                            { color: colors.textMuted },
                          ]}
                        >
                          Loading receipt...
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View
                    style={[
                      styles.noImageBox,
                      {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        imageError ? "cloud-offline-outline" : "image-outline"
                      }
                      size={32}
                      color={colors.textSubtle}
                    />
                    <Text
                      style={[styles.noImageText, { color: colors.textMuted }]}
                    >
                      {imageError
                        ? "Receipt image could not be loaded. Settlements recorded before the latest upload fix may not have the image file in storage."
                        : "No receipt image attached to this settlement."}
                    </Text>
                  </View>
                )}

                {selectedReceipt.receipt.receipt_id ? (
                  <View
                    style={[
                      styles.metaBox,
                      {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.metaLabel, { color: colors.textMuted }]}
                    >
                      Filename
                    </Text>
                    <Text style={[styles.metaValue, { color: colors.text }]}>
                      {selectedReceipt.receipt.original_filename || "—"}
                    </Text>

                    <Text
                      style={[styles.metaLabel, { color: colors.textMuted }]}
                    >
                      File Type
                    </Text>
                    <Text style={[styles.metaValue, { color: colors.text }]}>
                      {selectedReceipt.receipt.mime_type || "—"}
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
  container: { flex: 1 },
  listContent: { padding: 16, paddingBottom: 32 },
  headerBlock: { marginBottom: 12 },
  summaryCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
  },
  summaryLabel: { fontSize: 13, fontWeight: "600" },
  summaryAmount: {
    fontSize: 28,
    fontWeight: "800",
    marginTop: 4,
  },
  summaryMeta: { fontSize: 13, marginTop: 4 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 10 : 6,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 2,
  },
  datePillRow: { gap: 8, paddingVertical: 2, marginBottom: 4 },
  datePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  datePillText: { fontSize: 13, fontWeight: "600" },
  customDateBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
    gap: 8,
  },
  customDateRow: {
    flexDirection: "row",
    gap: 10,
  },
  customDateCol: { flex: 1 },
  customDateLabel: { fontSize: 11, fontWeight: "600", marginBottom: 4 },
  datePickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  datePickerBtnText: { fontSize: 13, fontWeight: "600" },
  resetDatesBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  resetDatesText: { fontSize: 12, fontWeight: "700" },
  pickerBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  pickerCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingBottom: 24,
    overflow: "hidden",
  },
  pickerDoneText: { fontSize: 15, fontWeight: "700" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 10,
  },
  errorText: { fontSize: 13, flex: 1 },
  itemCard: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
  },
  itemTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  itemHeading: { flex: 1 },
  itemTitle: { fontSize: 16, fontWeight: "700" },
  itemMeta: { fontSize: 13, marginTop: 3 },
  amountCol: { alignItems: "flex-end", gap: 4 },
  amountText: { fontSize: 15, fontWeight: "800" },
  settledBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  settledBadgeText: { fontSize: 10, fontWeight: "800" },
  receiptRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  receiptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: "100%",
  },
  receiptChipText: { fontSize: 12, fontWeight: "600" },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700" },
  emptyText: { fontSize: 14, textAlign: "center" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 18,
  },
  modalCard: {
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
  },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  modalBody: { padding: 18, gap: 10 },
  proofTitle: { fontSize: 17, fontWeight: "700" },
  proofSubtitle: { fontSize: 13 },
  imageFrame: {
    borderRadius: 12,
    overflow: "hidden",
    height: 300,
    marginTop: 6,
    position: "relative",
  },
  receiptImage: { width: "100%", height: "100%" },
  imageLoadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  loadingHint: { fontSize: 13, fontWeight: "600" },
  noImageBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  noImageText: { fontSize: 13, textAlign: "center", lineHeight: 19 },
  metaBox: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    gap: 2,
  },
  metaLabel: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 6,
    textTransform: "uppercase",
  },
  metaValue: { fontSize: 13, fontWeight: "500" },
});
