import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { getAuthUser } from "../auth";
import { HttpError, pool, toSafeCents } from "../db";
import { createPresignedDownloadUrl } from "../storage";

export const itemsRouter = Router();

const statusSchema = z.enum(["open", "partial", "settled"]);
const uuidSchema = z.string().uuid();

const updateItemSchema = z
  .object({
    title: z.string().trim().min(1, "Title cannot be empty").max(160).optional(),
    amount_cents: z
      .number()
      .int("amount_cents must be an integer")
      .positive("amount_cents must be greater than zero")
      .max(2_000_000_000, "amount_cents exceeds supported integer range")
      .optional(),
    note: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .transform((val) =>
        val === undefined ? undefined : val && val.length > 0 ? val : null
      ),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.amount_cents !== undefined ||
      data.note !== undefined,
    { message: "Provide at least one field to update" }
  );

const listItemsQuerySchema = z.object({
  friend_id: z.string().uuid().optional(),
  status: statusSchema.optional(),
});

const createItemSchema = z.object({
  friend_id: z.string().uuid("Valid friend_id is required"),
  title: z.string().trim().min(1, "Title is required").max(160),
  amount_cents: z
    .number()
    .int("amount_cents must be an integer")
    .positive("amount_cents must be greater than zero")
    .max(2_000_000_000, "amount_cents exceeds supported integer range"),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  currency: z
    .string()
    .trim()
    .length(3)
    .transform((val) => val.toUpperCase())
    .default("MYR"),
  borrowed_at: z.string().datetime().optional(),
});

interface LinkedReceiptJson {
  receipt_id: string | null;
  settlement_id: string;
  allocated_cents: number;
  settled_at: string;
  bucket: string | null;
  object_key: string | null;
  original_filename: string | null;
  mime_type: string | null;
  uploaded_at?: string | null;
}

interface ItemRow {
  id: string;
  friend_id: string;
  friend_name: string;
  title: string;
  note: string | null;
  currency: string;
  amount_cents: number | string;
  status: "open" | "partial" | "settled";
  borrowed_at: Date;
  settled_at: Date | null;
  created_at: Date;
  updated_at: Date;
  allocated_cents: number | string;
  receipts: LinkedReceiptJson[];
}

async function serializeItem(row: ItemRow, requestHost?: string) {
  const amountCents = toSafeCents(row.amount_cents);
  const allocatedCents = toSafeCents(row.allocated_cents);
  const remainingCents = Math.max(amountCents - allocatedCents, 0);

  const receipts = await Promise.all(
    (row.receipts || []).map(async (entry) => ({
      settlement_id: entry.settlement_id,
      allocated_cents: toSafeCents(entry.allocated_cents),
      settled_at: entry.settled_at,
      receipt_id: entry.receipt_id,
      bucket: entry.bucket,
      object_key: entry.object_key,
      original_filename: entry.original_filename,
      mime_type: entry.mime_type,
      uploaded_at: entry.uploaded_at ?? null,
      preview_url:
        entry.bucket && entry.object_key
          ? await createPresignedDownloadUrl({
              bucket: entry.bucket,
              objectKey: entry.object_key,
              requestHost,
            })
          : null,
    }))
  );

  return {
    id: row.id,
    friend_id: row.friend_id,
    friend_name: row.friend_name,
    title: row.title,
    note: row.note,
    currency: row.currency.trim(),
    amount_cents: amountCents,
    allocated_cents: allocatedCents,
    remaining_cents: remainingCents,
    status: row.status,
    borrowed_at: row.borrowed_at,
    settled_at: row.settled_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    receipts,
  };
}

itemsRouter.get(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const filters = listItemsQuerySchema.parse(req.query);
      const conditions: string[] = ["di.user_id = $1"];
      const params: unknown[] = [authUser.id];

      if (filters.friend_id) {
        params.push(filters.friend_id);
        conditions.push(`di.friend_id = $${params.length}`);
      }

      if (filters.status) {
        params.push(filters.status);
        conditions.push(`di.status = $${params.length}`);
      }

      const whereClause = `WHERE ${conditions.join(" AND ")}`;

      const result = await pool.query<ItemRow>(
        `SELECT
           di.id,
           di.friend_id,
           f.name AS friend_name,
           di.title,
           di.note,
           di.currency,
           di.amount_cents,
           di.status,
           di.borrowed_at,
           di.settled_at,
           di.created_at,
           di.updated_at,
           COALESCE(SUM(sa.allocated_cents), 0)::int AS allocated_cents,
           COALESCE(
             json_agg(
               json_build_object(
                 'settlement_id', s.id,
                 'allocated_cents', sa.allocated_cents,
                 'settled_at', s.settled_at,
                 'receipt_id', r.id,
                 'bucket', r.bucket,
                 'object_key', r.object_key,
                 'original_filename', r.original_filename,
                 'mime_type', r.mime_type,
                 'uploaded_at', r.uploaded_at
               )
               ORDER BY s.settled_at DESC
             ) FILTER (WHERE sa.id IS NOT NULL),
             '[]'::json
           ) AS receipts
         FROM debt_items di
         INNER JOIN friends f ON f.id = di.friend_id
         LEFT JOIN settlement_allocations sa ON sa.debt_item_id = di.id
         LEFT JOIN settlements s ON s.id = sa.settlement_id
         LEFT JOIN receipts r ON r.id = s.receipt_id
         ${whereClause}
         GROUP BY
           di.id,
           f.name,
           di.friend_id,
           di.title,
           di.note,
           di.currency,
           di.amount_cents,
           di.status,
           di.borrowed_at,
           di.settled_at,
           di.created_at,
           di.updated_at
         ORDER BY
           COALESCE(di.settled_at, di.borrowed_at) DESC,
           di.created_at DESC`,
        params
      );

      const requestHost = req.get("host");
      const items = await Promise.all(
        result.rows.map((row) => serializeItem(row, requestHost))
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  }
);

itemsRouter.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = createItemSchema.parse(req.body);

      const friendCheck = await pool.query<{ id: string; name: string }>(
        "SELECT id, name FROM friends WHERE id = $1 AND user_id = $2",
        [payload.friend_id, authUser.id]
      );
      if (friendCheck.rows.length === 0) {
        throw new HttpError(404, "FRIEND_NOT_FOUND", "Friend not found");
      }

      const borrowedAt = payload.borrowed_at
        ? new Date(payload.borrowed_at)
        : new Date();

      const insertResult = await pool.query<{
        id: string;
        friend_id: string;
        title: string;
        note: string | null;
        currency: string;
        amount_cents: number;
        status: "open" | "partial" | "settled";
        borrowed_at: Date;
        settled_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>(
        `INSERT INTO debt_items (
           user_id,
           friend_id,
           title,
           note,
           currency,
           amount_cents,
           status,
           borrowed_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'open', $7)
         RETURNING
           id,
           friend_id,
           title,
           note,
           currency,
           amount_cents,
           status,
           borrowed_at,
           settled_at,
           created_at,
           updated_at`,
        [
          authUser.id,
          payload.friend_id,
          payload.title,
          payload.note ?? null,
          payload.currency,
          payload.amount_cents,
          borrowedAt,
        ]
      );

      const item = insertResult.rows[0];
      res.status(201).json({
        item: {
          ...item,
          currency: item.currency.trim(),
          friend_name: friendCheck.rows[0].name,
          allocated_cents: 0,
          remaining_cents: toSafeCents(item.amount_cents),
          receipts: [],
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

itemsRouter.patch(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const itemId = uuidSchema.parse(req.params.id);
      const payload = updateItemSchema.parse(req.body);

      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        const existingResult = await client.query<{
          id: string;
          title: string;
          note: string | null;
          amount_cents: number;
          status: "open" | "partial" | "settled";
        }>(
          `SELECT id, title, note, amount_cents, status
           FROM debt_items
           WHERE id = $1 AND user_id = $2
           FOR UPDATE`,
          [itemId, authUser.id]
        );

        if (existingResult.rows.length === 0) {
          throw new HttpError(404, "ITEM_NOT_FOUND", "Debt item not found");
        }

        const existing = existingResult.rows[0];
        const allocResult = await client.query<{
          allocated_cents: string | number;
        }>(
          `SELECT COALESCE(SUM(allocated_cents), 0)::int AS allocated_cents
           FROM settlement_allocations
           WHERE debt_item_id = $1`,
          [itemId]
        );
        const allocatedCents = toSafeCents(allocResult.rows[0].allocated_cents);

        const nextTitle = payload.title ?? existing.title;
        const nextNote =
          payload.note !== undefined ? payload.note : existing.note;
        const nextAmountCents =
          payload.amount_cents ?? toSafeCents(existing.amount_cents);

        if (nextAmountCents < allocatedCents) {
          throw new HttpError(
            409,
            "AMOUNT_BELOW_ALLOCATED",
            `Amount cannot be less than already settled amount (${allocatedCents} cents)`,
            { allocated_cents: allocatedCents }
          );
        }

        const nextStatus: "open" | "partial" | "settled" =
          allocatedCents === 0
            ? "open"
            : allocatedCents === nextAmountCents
              ? "settled"
              : "partial";

        await client.query(
          `UPDATE debt_items
           SET
             title = $1,
             note = $2,
             amount_cents = $3,
             status = $4::text,
             settled_at = CASE
               WHEN $4::text = 'settled' THEN COALESCE(settled_at, NOW())
               ELSE NULL
             END,
             updated_at = NOW()
           WHERE id = $5 AND user_id = $6`,
          [nextTitle, nextNote, nextAmountCents, nextStatus, itemId, authUser.id]
        );

        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }

      const fullResult = await pool.query<ItemRow>(
        `SELECT
           di.id,
           di.friend_id,
           f.name AS friend_name,
           di.title,
           di.note,
           di.currency,
           di.amount_cents,
           di.status,
           di.borrowed_at,
           di.settled_at,
           di.created_at,
           di.updated_at,
           COALESCE(SUM(sa.allocated_cents), 0)::int AS allocated_cents,
           COALESCE(
             json_agg(
               json_build_object(
                 'settlement_id', s.id,
                 'allocated_cents', sa.allocated_cents,
                 'settled_at', s.settled_at,
                 'receipt_id', r.id,
                 'bucket', r.bucket,
                 'object_key', r.object_key,
                 'original_filename', r.original_filename,
                 'mime_type', r.mime_type,
                 'uploaded_at', r.uploaded_at
               )
               ORDER BY s.settled_at DESC
             ) FILTER (WHERE sa.id IS NOT NULL),
             '[]'::json
           ) AS receipts
         FROM debt_items di
         INNER JOIN friends f ON f.id = di.friend_id
         LEFT JOIN settlement_allocations sa ON sa.debt_item_id = di.id
         LEFT JOIN settlements s ON s.id = sa.settlement_id
         LEFT JOIN receipts r ON r.id = s.receipt_id
         WHERE di.id = $1 AND di.user_id = $2
         GROUP BY
           di.id,
           f.name,
           di.friend_id,
           di.title,
           di.note,
           di.currency,
           di.amount_cents,
           di.status,
           di.borrowed_at,
           di.settled_at,
           di.created_at,
           di.updated_at`,
        [itemId, authUser.id]
      );

      const item = await serializeItem(fullResult.rows[0], req.get("host"));
      res.json({ item });
    } catch (err) {
      next(err);
    }
  }
);

itemsRouter.delete(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const itemId = uuidSchema.parse(req.params.id);

      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        const itemCheck = await client.query<{ id: string }>(
          "SELECT id FROM debt_items WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [itemId, authUser.id]
        );
        if (itemCheck.rows.length === 0) {
          throw new HttpError(404, "ITEM_NOT_FOUND", "Debt item not found");
        }

        const deletedAllocs = await client.query<{ settlement_id: string }>(
          `DELETE FROM settlement_allocations
           WHERE debt_item_id = $1
           RETURNING settlement_id`,
          [itemId]
        );

        const affectedSettlementIds = Array.from(
          new Set(deletedAllocs.rows.map((r) => r.settlement_id))
        );

        for (const settlementId of affectedSettlementIds) {
          const remainingSumRes = await client.query<{
            total_cents: string | number;
          }>(
            `SELECT COALESCE(SUM(allocated_cents), 0)::int AS total_cents
             FROM settlement_allocations
             WHERE settlement_id = $1`,
            [settlementId]
          );
          const remainingTotal = toSafeCents(
            remainingSumRes.rows[0].total_cents
          );
          if (remainingTotal === 0) {
            await client.query(
              "DELETE FROM settlements WHERE id = $1 AND user_id = $2",
              [settlementId, authUser.id]
            );
          } else {
            await client.query(
              "UPDATE settlements SET paid_amount_cents = $1 WHERE id = $2 AND user_id = $3",
              [remainingTotal, settlementId, authUser.id]
            );
          }
        }

        await client.query(
          "DELETE FROM debt_items WHERE id = $1 AND user_id = $2",
          [itemId, authUser.id]
        );

        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }

      res.json({ deleted: true, id: itemId });
    } catch (err) {
      next(err);
    }
  }
);
