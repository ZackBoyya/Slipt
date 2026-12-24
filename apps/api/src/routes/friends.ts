import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { getAuthUser } from "../auth";
import { HttpError, pool, toSafeCents } from "../db";
import { deleteStoredObject } from "../storage";

export const friendsRouter = Router();

const uuidSchema = z.string().uuid();

const createFriendSchema = z.object({
  name: z.string().trim().min(1, "Friend name is required").max(120),
  phone: z
    .string()
    .trim()
    .max(40)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  email: z
    .string()
    .trim()
    .email("Must be a valid email address")
    .max(160)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((val) => (val && val.length > 0 ? val : null)),
});

interface FriendRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  created_at: Date;
  open_cents: string | number;
  open_items_count: string | number;
}

function serializeFriend(row: FriendRow) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    created_at: row.created_at,
    open_cents: toSafeCents(row.open_cents),
    open_items_count: toSafeCents(row.open_items_count),
  };
}

const FRIENDS_SUMMARY_CTE = `
  WITH item_balances AS (
    SELECT
      di.id,
      di.friend_id,
      di.status,
      GREATEST(
        di.amount_cents - COALESCE(SUM(sa.allocated_cents), 0),
        0
      )::int AS remaining_cents
    FROM debt_items di
    LEFT JOIN settlement_allocations sa ON sa.debt_item_id = di.id
    WHERE di.user_id = $1
    GROUP BY di.id, di.friend_id, di.status, di.amount_cents
  )
  SELECT
    f.id,
    f.name,
    f.phone,
    f.email,
    f.created_at,
    COALESCE(
      SUM(CASE WHEN ib.status <> 'settled' THEN ib.remaining_cents ELSE 0 END),
      0
    )::int AS open_cents,
    COALESCE(
      COUNT(CASE WHEN ib.status <> 'settled' THEN 1 END),
      0
    )::int AS open_items_count
  FROM friends f
  LEFT JOIN item_balances ib ON ib.friend_id = f.id
`;

friendsRouter.get(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const result = await pool.query<FriendRow>(
        `${FRIENDS_SUMMARY_CTE}
         WHERE f.user_id = $1
         GROUP BY f.id, f.name, f.phone, f.email, f.created_at
         ORDER BY open_cents DESC, lower(f.name) ASC`,
        [authUser.id]
      );
      res.json({ friends: result.rows.map(serializeFriend) });
    } catch (err) {
      next(err);
    }
  }
);

friendsRouter.get(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const friendId = uuidSchema.parse(req.params.id);
      const result = await pool.query<FriendRow>(
        `${FRIENDS_SUMMARY_CTE}
         WHERE f.user_id = $1 AND f.id = $2
         GROUP BY f.id, f.name, f.phone, f.email, f.created_at`,
        [authUser.id, friendId]
      );

      if (result.rows.length === 0) {
        throw new HttpError(404, "FRIEND_NOT_FOUND", "Friend not found");
      }

      res.json({ friend: serializeFriend(result.rows[0]) });
    } catch (err) {
      next(err);
    }
  }
);

friendsRouter.post(
  "/",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = createFriendSchema.parse(req.body);
      const result = await pool.query<{
        id: string;
        name: string;
        phone: string | null;
        email: string | null;
        created_at: Date;
      }>(
        `INSERT INTO friends (user_id, name, phone, email)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, phone, email, created_at`,
        [authUser.id, payload.name, payload.phone ?? null, payload.email ?? null]
      );

      const created = result.rows[0];
      res.status(201).json({
        friend: {
          ...created,
          open_cents: 0,
          open_items_count: 0,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

friendsRouter.patch(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const friendId = uuidSchema.parse(req.params.id);
      const payload = createFriendSchema.parse(req.body);

      const updated = await pool.query<{ id: string }>(
        `UPDATE friends
         SET name = $1, phone = $2, email = $3
         WHERE id = $4 AND user_id = $5
         RETURNING id`,
        [
          payload.name,
          payload.phone ?? null,
          payload.email ?? null,
          friendId,
          authUser.id,
        ]
      );

      if (updated.rows.length === 0) {
        throw new HttpError(404, "FRIEND_NOT_FOUND", "Friend not found");
      }

      const summary = await pool.query<FriendRow>(
        `${FRIENDS_SUMMARY_CTE}
         WHERE f.user_id = $1 AND f.id = $2
         GROUP BY f.id, f.name, f.phone, f.email, f.created_at`,
        [authUser.id, friendId]
      );

      res.json({ friend: serializeFriend(summary.rows[0]) });
    } catch (err) {
      next(err);
    }
  }
);

friendsRouter.delete(
  "/:id",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const friendId = uuidSchema.parse(req.params.id);

      const client = await pool.connect();
      let receiptsToDelete: Array<{ bucket: string; object_key: string }> = [];
      try {
        await client.query("BEGIN");

        const friendCheck = await client.query<{ id: string }>(
          "SELECT id FROM friends WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [friendId, authUser.id]
        );
        if (friendCheck.rows.length === 0) {
          throw new HttpError(404, "FRIEND_NOT_FOUND", "Friend not found");
        }

        const receiptResult = await client.query<{
          bucket: string;
          object_key: string;
        }>(
          "SELECT bucket, object_key FROM receipts WHERE friend_id = $1 AND user_id = $2",
          [friendId, authUser.id]
        );
        receiptsToDelete = receiptResult.rows;

        await client.query(
          `DELETE FROM settlement_allocations
           WHERE debt_item_id IN (
             SELECT id FROM debt_items WHERE friend_id = $1 AND user_id = $2
           )`,
          [friendId, authUser.id]
        );

        await client.query(
          `DELETE FROM settlements
           WHERE user_id = $2
             AND (
               friend_id = $1
               OR NOT EXISTS (
                 SELECT 1 FROM settlement_allocations sa
                 WHERE sa.settlement_id = settlements.id
               )
             )`,
          [friendId, authUser.id]
        );

        await client.query(
          "DELETE FROM receipts WHERE friend_id = $1 AND user_id = $2",
          [friendId, authUser.id]
        );

        await client.query(
          "DELETE FROM friends WHERE id = $1 AND user_id = $2",
          [friendId, authUser.id]
        );

        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }

      if (receiptsToDelete.length > 0) {
        await Promise.allSettled(
          receiptsToDelete.map((obj) =>
            deleteStoredObject(obj.bucket, obj.object_key)
          )
        );
      }

      res.json({ deleted: true, id: friendId });
    } catch (err) {
      next(err);
    }
  }
);
