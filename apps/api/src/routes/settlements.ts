import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { getAuthUser } from "../auth";
import { HttpError, pool, toSafeCents } from "../db";
import { createPresignedDownloadUrl } from "../storage";

export const settlementsRouter = Router();

const listSettlementsQuerySchema = z.object({
  friend_id: z.string().uuid().optional(),
});

const allocationSchema = z.object({
  debt_item_id: z.string().uuid("Valid debt_item_id is required"),
  allocated_cents: z
    .number()
    .int("allocated_cents must be an integer")
    .positive("allocated_cents must be greater than zero")
    .max(2_000_000_000, "allocated_cents exceeds supported integer range"),
});

const createSettlementSchema = z.object({
  friend_id: z.string().uuid().optional().nullable(),
  receipt_id: z.string().uuid().optional().nullable(),
  currency: z
    .string()
    .trim()
    .length(3)
    .transform((val) => val.toUpperCase())
    .default("MYR"),
  paid_amount_cents: z
    .number()
    .int("paid_amount_cents must be an integer")
    .positive("paid_amount_cents must be greater than zero")
    .max(2_000_000_000, "paid_amount_cents exceeds supported integer range"),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  allocations: z
    .array(allocationSchema)
    .min(1, "At least one debt item allocation is required"),
});

interface LockedDebtItemRow {
  id: string;
  friend_id: string;
  amount_cents: number;
  currency: string;
  status: "open" | "partial" | "settled";
}

settlementsRouter.get(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const filters = listSettlementsQuerySchema.parse(req.query);
      const params: unknown[] = [authUser.id];
      const conditions: string[] = ["s.user_id = $1"];

      if (filters.friend_id) {
        params.push(filters.friend_id);
        conditions.push(`s.friend_id = $${params.length}`);
      }
      const whereClause = `WHERE ${conditions.join(" AND ")}`;

      const result = await pool.query<{
        id: string;
        friend_id: string | null;
        receipt_id: string | null;
        currency: string;
        paid_amount_cents: number;
        note: string | null;
        settled_at: Date;
        created_at: Date;
        bucket: string | null;
        object_key: string | null;
        original_filename: string | null;
        mime_type: string | null;
        allocations: Array<{
          id: string;
          debt_item_id: string;
          allocated_cents: number;
        }>;
      }>(
        `SELECT
           s.id,
           s.friend_id,
           s.receipt_id,
           s.currency,
           s.paid_amount_cents,
           s.note,
           s.settled_at,
           s.created_at,
           r.bucket,
           r.object_key,
           r.original_filename,
           r.mime_type,
           COALESCE(
             json_agg(
               json_build_object(
                 'id', sa.id,
                 'debt_item_id', sa.debt_item_id,
                 'allocated_cents', sa.allocated_cents
               )
               ORDER BY sa.created_at ASC
             ) FILTER (WHERE sa.id IS NOT NULL),
             '[]'::json
           ) AS allocations
         FROM settlements s
         LEFT JOIN receipts r ON r.id = s.receipt_id
         LEFT JOIN settlement_allocations sa ON sa.settlement_id = s.id
         ${whereClause}
         GROUP BY
           s.id,
           s.friend_id,
           s.receipt_id,
           s.currency,
           s.paid_amount_cents,
           s.note,
           s.settled_at,
           s.created_at,
           r.bucket,
           r.object_key,
           r.original_filename,
           r.mime_type
         ORDER BY s.settled_at DESC`,
        params
      );

      const requestHost = req.get("host");
      const settlements = await Promise.all(
        result.rows.map(async (row) => ({
          id: row.id,
          friend_id: row.friend_id,
          receipt_id: row.receipt_id,
          currency: row.currency.trim(),
          paid_amount_cents: toSafeCents(row.paid_amount_cents),
          note: row.note,
          settled_at: row.settled_at,
          created_at: row.created_at,
          receipt:
            row.receipt_id && row.bucket && row.object_key
              ? {
                  id: row.receipt_id,
                  bucket: row.bucket,
                  object_key: row.object_key,
                  original_filename: row.original_filename,
                  mime_type: row.mime_type,
                  preview_url: await createPresignedDownloadUrl({
                    bucket: row.bucket,
                    objectKey: row.object_key,
                    requestHost,
                  }),
                }
              : null,
          allocations: (row.allocations || []).map((alloc) => ({
            id: alloc.id,
            debt_item_id: alloc.debt_item_id,
            allocated_cents: toSafeCents(alloc.allocated_cents),
          })),
        }))
      );

      res.json({ settlements });
    } catch (err) {
      next(err);
    }
  }
);

settlementsRouter.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = createSettlementSchema.parse(req.body);

      const seenItemIds = new Set<string>();
      let allocatedSum = 0;
      for (const allocation of payload.allocations) {
        if (seenItemIds.has(allocation.debt_item_id)) {
          throw new HttpError(
            400,
            "DUPLICATE_ALLOCATION_ITEM",
            `Duplicate allocation for debt_item_id ${allocation.debt_item_id}`
          );
        }
        seenItemIds.add(allocation.debt_item_id);
        allocatedSum += allocation.allocated_cents;
      }

      if (!Number.isSafeInteger(allocatedSum)) {
        throw new HttpError(
          400,
          "ALLOCATION_OVERFLOW",
          "Total allocated cents exceeds safe integer range"
        );
      }

      if (allocatedSum !== payload.paid_amount_cents) {
        throw new HttpError(
          400,
          "ALLOCATION_SUM_MISMATCH",
          `Sum of allocations (${allocatedSum}) must equal paid_amount_cents (${payload.paid_amount_cents})`,
          {
            allocated_sum_cents: allocatedSum,
            paid_amount_cents: payload.paid_amount_cents,
          }
        );
      }

      const sortedItemIds = Array.from(seenItemIds).sort((a, b) =>
        a.localeCompare(b)
      );

      const client = await pool.connect();
      try {
        await client.query("BEGIN");

        if (payload.receipt_id) {
          const receiptCheck = await client.query<{ id: string }>(
            "SELECT id FROM receipts WHERE id = $1 AND user_id = $2",
            [payload.receipt_id, authUser.id]
          );
          if (receiptCheck.rows.length === 0) {
            throw new HttpError(404, "RECEIPT_NOT_FOUND", "Receipt not found");
          }
          await client.query(
            "UPDATE receipts SET uploaded_at = COALESCE(uploaded_at, NOW()) WHERE id = $1 AND user_id = $2",
            [payload.receipt_id, authUser.id]
          );
        }

        // Lock target debt_items rows deterministically without GROUP BY.
        const lockedResult = await client.query<LockedDebtItemRow>(
          `SELECT id, friend_id, amount_cents, currency, status
           FROM debt_items
           WHERE id = ANY($1::uuid[]) AND user_id = $2
           ORDER BY id ASC
           FOR UPDATE`,
          [sortedItemIds, authUser.id]
        );

        const itemMap = new Map<string, LockedDebtItemRow>();
        for (const row of lockedResult.rows) {
          itemMap.set(row.id, row);
        }

        const missingIds = sortedItemIds.filter((id) => !itemMap.has(id));
        if (missingIds.length > 0) {
          throw new HttpError(
            404,
            "DEBT_ITEM_NOT_FOUND",
            `Debt item(s) not found: ${missingIds.join(", ")}`,
            { missing_ids: missingIds }
          );
        }

        let resolvedFriendId = payload.friend_id ?? null;
        for (const item of lockedResult.rows) {
          if (item.currency.trim() !== payload.currency) {
            throw new HttpError(
              400,
              "CURRENCY_MISMATCH",
              `Debt item ${item.id} currency (${item.currency.trim()}) does not match settlement currency (${payload.currency})`
            );
          }

          if (resolvedFriendId === null) {
            resolvedFriendId = item.friend_id;
          } else if (item.friend_id !== resolvedFriendId) {
            throw new HttpError(
              400,
              "FRIEND_MISMATCH",
              "All items in a settlement must belong to the same friend"
            );
          }
        }

        const existingAllocResult = await client.query<{
          debt_item_id: string;
          allocated_cents: string | number;
        }>(
          `SELECT
             debt_item_id,
             COALESCE(SUM(allocated_cents), 0)::int AS allocated_cents
           FROM settlement_allocations
           WHERE debt_item_id = ANY($1::uuid[])
           GROUP BY debt_item_id`,
          [sortedItemIds]
        );

        const existingAllocMap = new Map<string, number>();
        for (const row of existingAllocResult.rows) {
          existingAllocMap.set(
            row.debt_item_id,
            toSafeCents(row.allocated_cents)
          );
        }

        const allocationPlan: Array<{
          debt_item_id: string;
          allocated_cents: number;
          new_total_allocated_cents: number;
          remaining_cents: number;
          new_status: "open" | "partial" | "settled";
        }> = [];

        for (const alloc of payload.allocations) {
          const item = itemMap.get(alloc.debt_item_id)!;
          const amountCents = toSafeCents(item.amount_cents);
          const alreadyAllocated = existingAllocMap.get(item.id) ?? 0;
          const remainingBefore = amountCents - alreadyAllocated;

          if (alloc.allocated_cents > remainingBefore) {
            throw new HttpError(
              409,
              "OVER_ALLOCATION",
              `Allocation (${alloc.allocated_cents}) exceeds remaining balance (${remainingBefore}) for item ${item.id}`,
              {
                debt_item_id: item.id,
                requested_cents: alloc.allocated_cents,
                remaining_cents: remainingBefore,
              }
            );
          }

          const newTotalAllocated = alreadyAllocated + alloc.allocated_cents;
          const remainingAfter = amountCents - newTotalAllocated;
          const newStatus: "open" | "partial" | "settled" =
            newTotalAllocated === 0
              ? "open"
              : remainingAfter === 0
                ? "settled"
                : "partial";

          allocationPlan.push({
            debt_item_id: item.id,
            allocated_cents: alloc.allocated_cents,
            new_total_allocated_cents: newTotalAllocated,
            remaining_cents: remainingAfter,
            new_status: newStatus,
          });
        }

        const settlementInsert = await client.query<{
          id: string;
          friend_id: string | null;
          receipt_id: string | null;
          currency: string;
          paid_amount_cents: number;
          note: string | null;
          settled_at: Date;
          created_at: Date;
        }>(
          `INSERT INTO settlements (
             user_id,
             friend_id,
             receipt_id,
             currency,
             paid_amount_cents,
             note
           )
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING
             id,
             friend_id,
             receipt_id,
             currency,
             paid_amount_cents,
             note,
             settled_at,
             created_at`,
          [
            authUser.id,
            resolvedFriendId,
            payload.receipt_id ?? null,
            payload.currency,
            payload.paid_amount_cents,
            payload.note ?? null,
          ]
        );

        const settlement = settlementInsert.rows[0];
        const insertedAllocations: Array<{
          id: string;
          settlement_id: string;
          debt_item_id: string;
          allocated_cents: number;
          created_at: Date;
        }> = [];
        const updatedItems: Array<{
          id: string;
          status: "open" | "partial" | "settled";
          amount_cents: number;
          allocated_cents: number;
          remaining_cents: number;
          settled_at: Date | null;
        }> = [];

        for (const entry of allocationPlan) {
          const allocInsert = await client.query<{
            id: string;
            settlement_id: string;
            debt_item_id: string;
            allocated_cents: number;
            created_at: Date;
          }>(
            `INSERT INTO settlement_allocations (
               settlement_id,
               debt_item_id,
               allocated_cents
             )
             VALUES ($1, $2, $3)
             RETURNING id, settlement_id, debt_item_id, allocated_cents, created_at`,
            [settlement.id, entry.debt_item_id, entry.allocated_cents]
          );
          insertedAllocations.push({
            ...allocInsert.rows[0],
            allocated_cents: toSafeCents(allocInsert.rows[0].allocated_cents),
          });

          const itemUpdate = await client.query<{
            id: string;
            status: "open" | "partial" | "settled";
            amount_cents: number;
            settled_at: Date | null;
          }>(
            `UPDATE debt_items
             SET
               status = $2::text,
               settled_at = CASE WHEN $2::text = 'settled' THEN NOW() ELSE NULL END,
               updated_at = NOW()
             WHERE id = $1
             RETURNING id, status, amount_cents, settled_at`,
            [entry.debt_item_id, entry.new_status]
          );

          const updated = itemUpdate.rows[0];
          updatedItems.push({
            id: updated.id,
            status: updated.status,
            amount_cents: toSafeCents(updated.amount_cents),
            allocated_cents: entry.new_total_allocated_cents,
            remaining_cents: entry.remaining_cents,
            settled_at: updated.settled_at,
          });
        }

        await client.query("COMMIT");

        res.status(201).json({
          settlement: {
            ...settlement,
            currency: settlement.currency.trim(),
            paid_amount_cents: toSafeCents(settlement.paid_amount_cents),
          },
          allocations: insertedAllocations,
          updated_items: updatedItems,
        });
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      next(err);
    }
  }
);
