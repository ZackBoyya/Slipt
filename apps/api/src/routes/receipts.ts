import crypto from "node:crypto";
import path from "node:path";
import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { getAuthUser } from "../auth";
import { getDefaultBucket, HttpError, pool } from "../db";
import {
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  putStoredObject,
} from "../storage";

export const receiptsRouter = Router();

const uuidSchema = z.string().uuid();

const createReceiptSchema = z.object({
  friend_id: z.string().uuid().optional().nullable(),
  original_filename: z
    .string()
    .trim()
    .min(1, "original_filename is required")
    .max(255),
  mime_type: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+$/, "Invalid MIME type")
    .max(120),
  size_bytes: z
    .number()
    .int("size_bytes must be an integer")
    .nonnegative("size_bytes cannot be negative")
    .max(50 * 1024 * 1024, "Receipt exceeds 50 MB metadata limit")
    .optional()
    .nullable(),
  sha256: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{64}$/, "sha256 must be a 64-character hex digest")
    .optional()
    .nullable(),
});

interface ReceiptRow {
  id: string;
  friend_id: string | null;
  bucket: string;
  object_key: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number | null;
  sha256: string | null;
  uploaded_at: Date | null;
  created_at: Date;
}

function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName).toLowerCase();
  const cleaned = base.replace(/[^a-z0-9._-]+/g, "-").replace(/-+/g, "-");
  return cleaned.length > 0 ? cleaned.slice(0, 100) : "receipt.jpg";
}

function buildObjectKey(userId: string, originalFilename: string): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const safeName = sanitizeFilename(originalFilename);
  return `receipts/${userId}/${year}/${month}/${crypto.randomUUID()}-${safeName}`;
}

async function serializeReceipt(row: ReceiptRow, requestHost?: string) {
  const previewUrl = await createPresignedDownloadUrl({
    bucket: row.bucket,
    objectKey: row.object_key,
    requestHost,
  });
  return {
    ...row,
    preview_url: previewUrl,
  };
}

receiptsRouter.get(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const requestHost = req.get("host");
      const result = await pool.query<ReceiptRow>(
        `SELECT
           id,
           friend_id,
           bucket,
           object_key,
           original_filename,
           mime_type,
           size_bytes,
           sha256,
           uploaded_at,
           created_at
         FROM receipts
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [authUser.id]
      );
      const receipts = await Promise.all(
        result.rows.map((row) => serializeReceipt(row, requestHost))
      );
      res.json({ receipts });
    } catch (err) {
      next(err);
    }
  }
);

receiptsRouter.get(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const receiptId = uuidSchema.parse(req.params.id);
      const result = await pool.query<ReceiptRow>(
        `SELECT
           id,
           friend_id,
           bucket,
           object_key,
           original_filename,
           mime_type,
           size_bytes,
           sha256,
           uploaded_at,
           created_at
         FROM receipts
         WHERE id = $1 AND user_id = $2`,
        [receiptId, authUser.id]
      );
      if (result.rows.length === 0) {
        throw new HttpError(404, "RECEIPT_NOT_FOUND", "Receipt not found");
      }
      const receipt = await serializeReceipt(result.rows[0], req.get("host"));
      res.json({ receipt });
    } catch (err) {
      next(err);
    }
  }
);

const uploadReceiptFileSchema = z.object({
  base64: z.string().min(1, "Receipt image data is required"),
});

const MAX_RECEIPT_UPLOAD_BYTES = 10 * 1024 * 1024;

receiptsRouter.put(
  "/:id/file",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const receiptId = uuidSchema.parse(req.params.id);
      const payload = uploadReceiptFileSchema.parse(req.body);

      const cleanedBase64 = payload.base64
        .replace(/^data:[^;]+;base64,/, "")
        .replace(/\s+/g, "");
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

      const existing = await pool.query<ReceiptRow>(
        `SELECT
           id,
           friend_id,
           bucket,
           object_key,
           original_filename,
           mime_type,
           size_bytes,
           sha256,
           uploaded_at,
           created_at
         FROM receipts
         WHERE id = $1 AND user_id = $2`,
        [receiptId, authUser.id]
      );
      if (existing.rows.length === 0) {
        throw new HttpError(404, "RECEIPT_NOT_FOUND", "Receipt not found");
      }

      const row = existing.rows[0];
      await putStoredObject({
        bucket: row.bucket,
        objectKey: row.object_key,
        body: buffer,
        mimeType: row.mime_type,
      });

      const updated = await pool.query<ReceiptRow>(
        `UPDATE receipts
         SET size_bytes = $1, uploaded_at = NOW()
         WHERE id = $2 AND user_id = $3
         RETURNING
           id,
           friend_id,
           bucket,
           object_key,
           original_filename,
           mime_type,
           size_bytes,
           sha256,
           uploaded_at,
           created_at`,
        [buffer.length, receiptId, authUser.id]
      );

      const receipt = await serializeReceipt(updated.rows[0], req.get("host"));
      res.json({ receipt });
    } catch (err) {
      next(err);
    }
  }
);

receiptsRouter.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = createReceiptSchema.parse(req.body);

      if (payload.friend_id) {
        const friendCheck = await pool.query<{ id: string }>(
          "SELECT id FROM friends WHERE id = $1 AND user_id = $2",
          [payload.friend_id, authUser.id]
        );
        if (friendCheck.rows.length === 0) {
          throw new HttpError(404, "FRIEND_NOT_FOUND", "Friend not found");
        }
      }

      const bucket = getDefaultBucket();
      const objectKey = buildObjectKey(authUser.id, payload.original_filename);

      const result = await pool.query<ReceiptRow>(
        `INSERT INTO receipts (
           user_id,
           friend_id,
           bucket,
           object_key,
           original_filename,
           mime_type,
           size_bytes,
           sha256
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING
           id,
           friend_id,
           bucket,
           object_key,
           original_filename,
           mime_type,
           size_bytes,
           sha256,
           uploaded_at,
           created_at`,
        [
          authUser.id,
          payload.friend_id ?? null,
          bucket,
          objectKey,
          payload.original_filename,
          payload.mime_type,
          payload.size_bytes ?? null,
          payload.sha256 ? payload.sha256.toLowerCase() : null,
        ]
      );

      const receipt = result.rows[0];
      const requestHost = req.get("host");
      const [{ uploadUrl, expiresInSeconds }, previewUrl] = await Promise.all([
        createPresignedUploadUrl({
          bucket,
          objectKey,
          mimeType: payload.mime_type,
          requestHost,
        }),
        createPresignedDownloadUrl({
          bucket,
          objectKey,
          requestHost,
        }),
      ]);

      res.status(201).json({
        receipt: {
          ...receipt,
          preview_url: previewUrl,
        },
        upload_target: {
          bucket,
          object_key: objectKey,
          method: "PUT",
          upload_url: uploadUrl,
          expires_in_seconds: expiresInSeconds,
          headers: {
            "Content-Type": payload.mime_type,
          },
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
