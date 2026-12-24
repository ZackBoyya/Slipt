import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  GestureResponderEvent,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { LinkedReceipt } from "../api/client";
import { useAppTheme } from "../theme/ThemeContext";
import { formatMyrFromCents, formatShortDate } from "../utils/currency";

export interface ReceiptProofPayload {
  itemTitle: string;
  friendName: string;
  currency: string;
  receipt: LinkedReceipt;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.75;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2))));
}

function getTouchDistance(event: GestureResponderEvent): number | null {
  const touches = event.nativeEvent.touches;
  if (!touches || touches.length < 2) {
    return null;
  }
  const dx = touches[0].pageX - touches[1].pageX;
  const dy = touches[0].pageY - touches[1].pageY;
  return Math.hypot(dx, dy);
}

function sanitizeShareFilename(
  originalFilename: string | null,
  mimeType: string | null
): string {
  const fallbackExt = mimeType?.includes("png") ? ".png" : ".jpg";
  if (!originalFilename) {
    return `slipt-receipt-${Date.now()}${fallbackExt}`;
  }
  const cleaned = originalFilename
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-");
  return cleaned.length > 0 ? cleaned : `slipt-receipt-${Date.now()}${fallbackExt}`;
}

export function ReceiptProofModal({
  payload,
  onClose,
}: {
  payload: ReceiptProofPayload | null;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  const [zoom, setZoom] = useState(1);
  const [fullScreen, setFullScreen] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [sharing, setSharing] = useState(false);

  const pinchStartRef = useRef<{ distance: number; initialZoom: number } | null>(
    null
  );

  useEffect(() => {
    setZoom(1);
    setFullScreen(false);
    setImageError(false);
    setImageLoading(Boolean(payload?.receipt.preview_url));
    setSharing(false);
    pinchStartRef.current = null;
  }, [payload]);

  const baseWidth = fullScreen
    ? Math.max(240, screenWidth - 24)
    : Math.max(220, screenWidth - 72);
  const baseHeight = fullScreen ? Math.max(320, screenHeight - 210) : 290;

  function handleTouchStart(event: GestureResponderEvent) {
    const distance = getTouchDistance(event);
    if (distance !== null && distance > 0) {
      pinchStartRef.current = { distance, initialZoom: zoom };
    }
  }

  function handleTouchMove(event: GestureResponderEvent) {
    const distance = getTouchDistance(event);
    if (distance !== null && pinchStartRef.current) {
      const scale = distance / pinchStartRef.current.distance;
      setZoom(clampZoom(pinchStartRef.current.initialZoom * scale));
    }
  }

  function handleTouchEnd() {
    pinchStartRef.current = null;
  }

  async function handleShareReceipt() {
    if (!payload?.receipt.preview_url) {
      return;
    }

    setSharing(true);
    try {
      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert(
          "Sharing unavailable",
          "Sharing files is not supported on this device."
        );
        return;
      }

      const fileName = sanitizeShareFilename(
        payload.receipt.original_filename,
        payload.receipt.mime_type
      );
      const destination = new File(Paths.cache, fileName);
      const downloaded = await File.downloadFileAsync(
        payload.receipt.preview_url,
        destination,
        { idempotent: true }
      );

      await Sharing.shareAsync(downloaded.uri, {
        mimeType: payload.receipt.mime_type || "image/jpeg",
        dialogTitle: "Share or Save Receipt",
      });
    } catch (err) {
      Alert.alert(
        "Could not share receipt",
        err instanceof Error
          ? err.message
          : "Unable to download the receipt image."
      );
    } finally {
      setSharing(false);
    }
  }

  const hasPreview = Boolean(payload?.receipt.preview_url) && !imageError;

  return (
    <Modal
      visible={payload !== null}
      transparent={!fullScreen}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={[
          fullScreen ? styles.fullBackdrop : styles.modalBackdrop,
          { backgroundColor: fullScreen ? colors.bg : colors.overlay },
        ]}
      >
        <View
          style={[
            fullScreen ? styles.fullCard : styles.modalCard,
            { backgroundColor: colors.card },
          ]}
        >
          <View
            style={[styles.modalHeader, { borderBottomColor: colors.border }]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Settlement Proof
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close receipt viewer"
              hitSlop={8}
              onPress={onClose}
            >
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </Pressable>
          </View>

          {payload ? (
            <ScrollView
              contentContainerStyle={styles.modalBody}
              showsVerticalScrollIndicator={false}
            >
              {!fullScreen ? (
                <>
                  <Text style={[styles.proofTitle, { color: colors.text }]}>
                    {payload.itemTitle}
                  </Text>
                  <Text
                    style={[styles.proofSubtitle, { color: colors.textMuted }]}
                  >
                    {payload.friendName} ·{" "}
                    {formatMyrFromCents(
                      payload.receipt.allocated_cents,
                      payload.currency
                    )}{" "}
                    · {formatShortDate(payload.receipt.settled_at)}
                  </Text>
                </>
              ) : null}

              {hasPreview && payload.receipt.preview_url ? (
                <>
                  <View
                    style={[
                      styles.imageFrame,
                      {
                        backgroundColor: colors.cardAlt,
                        height: baseHeight,
                      },
                    ]}
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    onTouchCancel={handleTouchEnd}
                  >
                    <ScrollView
                      horizontal
                      scrollEnabled={zoom > 1}
                      showsHorizontalScrollIndicator={zoom > 1}
                      contentContainerStyle={styles.zoomScrollContent}
                    >
                      <ScrollView
                        nestedScrollEnabled
                        scrollEnabled={zoom > 1}
                        showsVerticalScrollIndicator={zoom > 1}
                        contentContainerStyle={styles.zoomScrollContent}
                      >
                        <Image
                          source={{ uri: payload.receipt.preview_url }}
                          style={{
                            width: baseWidth * zoom,
                            height: baseHeight * zoom,
                          }}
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
                      </ScrollView>
                    </ScrollView>

                    {imageLoading ? (
                      <View
                        style={[
                          styles.imageLoadingOverlay,
                          { backgroundColor: colors.cardAlt },
                        ]}
                      >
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

                  <View
                    style={[
                      styles.controlsBar,
                      {
                        backgroundColor: colors.cardAlt,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.zoomButtons}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Zoom out"
                        style={[
                          styles.controlBtn,
                          {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                          },
                          zoom <= MIN_ZOOM && styles.controlDisabled,
                        ]}
                        disabled={zoom <= MIN_ZOOM}
                        onPress={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
                      >
                        <Ionicons
                          name="remove"
                          size={18}
                          color={colors.text}
                        />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Reset zoom"
                        style={[
                          styles.zoomPill,
                          {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                          },
                        ]}
                        onPress={() => setZoom(1)}
                      >
                        <Text
                          style={[styles.zoomText, { color: colors.text }]}
                        >
                          {Math.round(zoom * 100)}%
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Zoom in"
                        style={[
                          styles.controlBtn,
                          {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                          },
                          zoom >= MAX_ZOOM && styles.controlDisabled,
                        ]}
                        disabled={zoom >= MAX_ZOOM}
                        onPress={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
                      >
                        <Ionicons name="add" size={18} color={colors.text} />
                      </Pressable>
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        fullScreen ? "Exit full screen" : "Full screen"
                      }
                      style={[
                        styles.controlBtn,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.border,
                        },
                      ]}
                      onPress={() => {
                        setFullScreen((prev) => !prev);
                        setZoom(1);
                      }}
                    >
                      <Ionicons
                        name={
                          fullScreen ? "contract-outline" : "expand-outline"
                        }
                        size={18}
                        color={colors.primaryText}
                      />
                    </Pressable>
                  </View>

                  <Pressable
                    style={[
                      styles.shareBtn,
                      { backgroundColor: colors.primary },
                      sharing && styles.controlDisabled,
                    ]}
                    disabled={sharing}
                    onPress={() => void handleShareReceipt()}
                  >
                    {sharing ? (
                      <ActivityIndicator
                        size="small"
                        color={colors.onPrimary}
                      />
                    ) : (
                      <>
                        <Ionicons
                          name="share-outline"
                          size={18}
                          color={colors.onPrimary}
                        />
                        <Text
                          style={[
                            styles.shareBtnText,
                            { color: colors.onPrimary },
                          ]}
                        >
                          Share / Save Receipt
                        </Text>
                      </>
                    )}
                  </Pressable>
                </>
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

              {!fullScreen && payload.receipt.receipt_id ? (
                <View
                  style={[
                    styles.metaBox,
                    {
                      backgroundColor: colors.cardAlt,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                    Filename
                  </Text>
                  <Text style={[styles.metaValue, { color: colors.text }]}>
                    {payload.receipt.original_filename || "—"}
                  </Text>

                  <Text style={[styles.metaLabel, { color: colors.textMuted }]}>
                    File Type
                  </Text>
                  <Text style={[styles.metaValue, { color: colors.text }]}>
                    {payload.receipt.mime_type || "—"}
                  </Text>
                </View>
              ) : null}
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 18,
  },
  fullBackdrop: {
    flex: 1,
    paddingTop: 42,
    paddingBottom: 12,
  },
  modalCard: {
    borderRadius: 18,
    maxHeight: "90%",
    overflow: "hidden",
  },
  fullCard: {
    flex: 1,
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
  modalBody: { padding: 14, gap: 10 },
  proofTitle: { fontSize: 17, fontWeight: "700" },
  proofSubtitle: { fontSize: 13 },
  imageFrame: {
    borderRadius: 12,
    overflow: "hidden",
    position: "relative",
  },
  zoomScrollContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
  },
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
  controlsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    padding: 6,
  },
  zoomButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  controlBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomPill: {
    height: 34,
    minWidth: 58,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomText: { fontSize: 12, fontWeight: "700" },
  controlDisabled: { opacity: 0.45 },
  shareBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 12,
  },
  shareBtnText: { fontSize: 14, fontWeight: "700" },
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
