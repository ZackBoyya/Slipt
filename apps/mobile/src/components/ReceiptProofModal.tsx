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
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 280;

interface Point {
  x: number;
  y: number;
}

interface GestureAnchor {
  mode: "pinch" | "pan";
  startDistance: number;
  startMid: Point;
  startPoint: Point;
  startZoom: number;
  startOffset: Point;
  moved: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampZoom(value: number): number {
  return clamp(Number(value.toFixed(3)), MIN_ZOOM, MAX_ZOOM);
}

function clampOffset(
  offset: Point,
  zoom: number,
  baseWidth: number,
  baseHeight: number
): Point {
  const maxX = Math.max(0, (baseWidth * (zoom - 1)) / 2);
  const maxY = Math.max(0, (baseHeight * (zoom - 1)) / 2);
  return {
    x: clamp(offset.x, -maxX, maxX),
    y: clamp(offset.y, -maxY, maxY),
  };
}

function getTwoTouchMetrics(
  event: GestureResponderEvent
): { distance: number; mid: Point } | null {
  const touches = event.nativeEvent.touches;
  if (!touches || touches.length < 2) {
    return null;
  }
  const t0 = touches[0];
  const t1 = touches[1];
  return {
    distance: Math.hypot(t0.pageX - t1.pageX, t0.pageY - t1.pageY),
    mid: {
      x: (t0.pageX + t1.pageX) / 2,
      y: (t0.pageY + t1.pageY) / 2,
    },
  };
}

function getSingleTouchPoint(event: GestureResponderEvent): Point | null {
  const touches = event.nativeEvent.touches;
  if (!touches || touches.length === 0) {
    return null;
  }
  return { x: touches[0].pageX, y: touches[0].pageY };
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
  return cleaned.length > 0
    ? cleaned
    : `slipt-receipt-${Date.now()}${fallbackExt}`;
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
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [gestureActive, setGestureActive] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [sharing, setSharing] = useState(false);

  const zoomRef = useRef(1);
  const offsetRef = useRef<Point>({ x: 0, y: 0 });
  const gestureRef = useRef<GestureAnchor | null>(null);
  const lastTapRef = useRef(0);

  function applyTransform(
    nextZoom: number,
    nextOffset: Point,
    width: number,
    height: number
  ) {
    const safeZoom = clampZoom(nextZoom);
    const safeOffset = clampOffset(nextOffset, safeZoom, width, height);
    zoomRef.current = safeZoom;
    offsetRef.current = safeOffset;
    setZoom(safeZoom);
    setOffset(safeOffset);
  }

  function resetTransform() {
    zoomRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    gestureRef.current = null;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setGestureActive(false);
  }

  useEffect(() => {
    zoomRef.current = 1;
    offsetRef.current = { x: 0, y: 0 };
    gestureRef.current = null;
    lastTapRef.current = 0;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setGestureActive(false);
    setFullScreen(false);
    setImageError(false);
    setImageLoading(Boolean(payload?.receipt.preview_url));
    setSharing(false);
  }, [payload]);

  const baseWidth = fullScreen
    ? Math.max(240, screenWidth - 28)
    : Math.max(220, screenWidth - 64);
  const baseHeight = fullScreen ? Math.max(340, screenHeight - 185) : 310;

  function beginAnchor(event: GestureResponderEvent) {
    const two = getTwoTouchMetrics(event);
    if (two && two.distance > 0) {
      gestureRef.current = {
        mode: "pinch",
        startDistance: two.distance,
        startMid: two.mid,
        startPoint: two.mid,
        startZoom: zoomRef.current,
        startOffset: { ...offsetRef.current },
        moved: true,
      };
      return;
    }

    const one = getSingleTouchPoint(event);
    if (one) {
      gestureRef.current = {
        mode: "pan",
        startDistance: 0,
        startMid: one,
        startPoint: one,
        startZoom: zoomRef.current,
        startOffset: { ...offsetRef.current },
        moved: false,
      };
    }
  }

  function handleResponderGrant(event: GestureResponderEvent) {
    setGestureActive(true);
    beginAnchor(event);
  }

  function handleResponderMove(event: GestureResponderEvent) {
    const touches = event.nativeEvent.touches;
    if (!touches || touches.length === 0) {
      return;
    }

    if (touches.length >= 2) {
      const two = getTwoTouchMetrics(event);
      if (!two || two.distance <= 0) {
        return;
      }
      if (!gestureRef.current || gestureRef.current.mode !== "pinch") {
        gestureRef.current = {
          mode: "pinch",
          startDistance: two.distance,
          startMid: two.mid,
          startPoint: two.mid,
          startZoom: zoomRef.current,
          startOffset: { ...offsetRef.current },
          moved: true,
        };
        return;
      }

      const anchor = gestureRef.current;
      const scaleRatio = two.distance / anchor.startDistance;
      const nextZoom = clampZoom(anchor.startZoom * scaleRatio);
      const nextOffset = {
        x: anchor.startOffset.x + (two.mid.x - anchor.startMid.x),
        y: anchor.startOffset.y + (two.mid.y - anchor.startMid.y),
      };
      applyTransform(nextZoom, nextOffset, baseWidth, baseHeight);
      return;
    }

    // Smoothly transition from 2-finger pinch to 1-finger pan without jumping.
    const one = getSingleTouchPoint(event);
    if (!one) {
      return;
    }
    if (!gestureRef.current || gestureRef.current.mode !== "pan") {
      gestureRef.current = {
        mode: "pan",
        startDistance: 0,
        startMid: one,
        startPoint: one,
        startZoom: zoomRef.current,
        startOffset: { ...offsetRef.current },
        moved: true,
      };
      return;
    }

    const anchor = gestureRef.current;
    const dx = one.x - anchor.startPoint.x;
    const dy = one.y - anchor.startPoint.y;
    if (Math.hypot(dx, dy) > 4) {
      anchor.moved = true;
    }

    if (zoomRef.current > MIN_ZOOM) {
      const nextOffset = {
        x: anchor.startOffset.x + dx,
        y: anchor.startOffset.y + dy,
      };
      applyTransform(zoomRef.current, nextOffset, baseWidth, baseHeight);
    }
  }

  function handleResponderRelease() {
    const anchor = gestureRef.current;
    gestureRef.current = null;
    setGestureActive(false);

    if (anchor && anchor.mode === "pan" && !anchor.moved) {
      const now = Date.now();
      if (now - lastTapRef.current <= DOUBLE_TAP_MS) {
        lastTapRef.current = 0;
        if (zoomRef.current > MIN_ZOOM) {
          resetTransform();
        } else {
          applyTransform(DOUBLE_TAP_ZOOM, { x: 0, y: 0 }, baseWidth, baseHeight);
        }
      } else {
        lastTapRef.current = now;
      }
    }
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
              scrollEnabled={!gestureActive}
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
                  >
                    <View
                      style={styles.gestureCanvas}
                      onStartShouldSetResponder={() => true}
                      onMoveShouldSetResponder={() => true}
                      onResponderTerminationRequest={() => false}
                      onResponderGrant={handleResponderGrant}
                      onResponderMove={handleResponderMove}
                      onResponderRelease={handleResponderRelease}
                      onResponderTerminate={handleResponderRelease}
                    >
                      <Image
                        source={{ uri: payload.receipt.preview_url }}
                        style={{
                          width: baseWidth,
                          height: baseHeight,
                          transform: [
                            { translateX: offset.x },
                            { translateY: offset.y },
                            { scale: zoom },
                          ],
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
                    </View>

                    {imageLoading ? (
                      <View
                        pointerEvents="none"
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

                    {/* Floating in-image overlay controls */}
                    <View style={styles.overlayControls}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Reset zoom"
                        style={styles.overlayPill}
                        onPress={resetTransform}
                      >
                        <Text style={styles.overlayText}>
                          {Math.round(zoom * 100)}%
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          fullScreen ? "Exit full view" : "Full view"
                        }
                        style={styles.overlayIconBtn}
                        onPress={() => {
                          setFullScreen((prev) => !prev);
                          resetTransform();
                        }}
                      >
                        <Ionicons
                          name={
                            fullScreen ? "contract-outline" : "expand-outline"
                          }
                          size={16}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    </View>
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
    alignItems: "center",
    justifyContent: "center",
  },
  gestureCanvas: {
    width: "100%",
    height: "100%",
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
  overlayControls: {
    position: "absolute",
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  overlayPill: {
    height: 30,
    minWidth: 50,
    borderRadius: 999,
    backgroundColor: "rgba(10, 18, 16, 0.74)",
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  overlayText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  overlayIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "rgba(10, 18, 16, 0.74)",
    alignItems: "center",
    justifyContent: "center",
  },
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
