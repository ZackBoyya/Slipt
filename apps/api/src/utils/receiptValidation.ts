import { HttpError } from "../db";

export const MAX_RECEIPT_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_RECEIPT_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
  "application/pdf",
]);

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis"]);
const HEIF_BRANDS = new Set(["mif1", "msf1"]);
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

export function normalizeReceiptMimeType(raw: string): string {
  const normalized = raw.trim().toLowerCase();
  return normalized === "image/jpg" ? "image/jpeg" : normalized;
}

export function isAllowedReceiptMimeType(mimeType: string): boolean {
  return ALLOWED_RECEIPT_MIME_TYPES.has(normalizeReceiptMimeType(mimeType));
}

export function detectReceiptMagicMimeType(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  if (buffer.length >= 6) {
    const header6 = buffer.subarray(0, 6).toString("ascii");
    if (header6 === "GIF87a" || header6 === "GIF89a") {
      return "image/gif";
    }
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString("ascii") === "%PDF-"
  ) {
    return "application/pdf";
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString("ascii") === "ftyp"
  ) {
    const brand = buffer.subarray(8, 12).toString("ascii").toLowerCase();
    if (HEIC_BRANDS.has(brand)) {
      return "image/heic";
    }
    if (HEIF_BRANDS.has(brand)) {
      return "image/heif";
    }
  }

  return null;
}

export function decodeAndValidateReceiptBase64(base64Input: string): {
  buffer: Buffer;
  detectedMimeType: string;
} {
  const cleanedBase64 = base64Input
    .replace(/^data:[^;]+;base64,/, "")
    .replace(/\s+/g, "");

  if (cleanedBase64.length === 0) {
    throw new HttpError(
      400,
      "EMPTY_RECEIPT_FILE",
      "Decoded receipt image is empty"
    );
  }

  if (!BASE64_PATTERN.test(cleanedBase64)) {
    throw new HttpError(
      400,
      "INVALID_RECEIPT_FILE",
      "Receipt payload is not valid base64"
    );
  }

  const buffer = Buffer.from(cleanedBase64, "base64");

  if (buffer.length === 0) {
    throw new HttpError(
      400,
      "EMPTY_RECEIPT_FILE",
      "Decoded receipt image is empty"
    );
  }

  if (buffer.length > MAX_RECEIPT_UPLOAD_BYTES) {
    throw new HttpError(
      400,
      "RECEIPT_TOO_LARGE",
      "Receipt image exceeds the 10 MB upload limit"
    );
  }

  const detectedMimeType = detectReceiptMagicMimeType(buffer);
  if (!detectedMimeType) {
    throw new HttpError(
      400,
      "INVALID_RECEIPT_FILE",
      "Receipt file must be a valid JPEG, PNG, WebP, GIF, HEIC, or PDF"
    );
  }

  return { buffer, detectedMimeType };
}
