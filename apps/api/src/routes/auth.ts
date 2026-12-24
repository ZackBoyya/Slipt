import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import {
  getAuthUser,
  hashPassword,
  requireAuth,
  signAccessToken,
  verifyPassword,
} from "../auth";
import { HttpError, pool } from "../db";
import { deleteStoredObject } from "../storage";

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(160)
    .transform((val) => val.toLowerCase()),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(160)
    .transform((val) => val.toLowerCase()),
  password: z.string().min(1, "Password is required").max(128),
});

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  created_at: Date;
}

authRouter.post(
  "/register",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payload = registerSchema.parse(req.body);

      const existing = await pool.query<{ id: string }>(
        "SELECT id FROM users WHERE lower(email) = lower($1)",
        [payload.email]
      );
      if (existing.rows.length > 0) {
        throw new HttpError(
          409,
          "EMAIL_ALREADY_EXISTS",
          "An account with that email already exists"
        );
      }

      const passwordHash = await hashPassword(payload.password);

      let created: {
        id: string;
        email: string;
        name: string;
        created_at: Date;
      };
      try {
        const insertResult = await pool.query<{
          id: string;
          email: string;
          name: string;
          created_at: Date;
        }>(
          `INSERT INTO users (email, name, password_hash)
           VALUES ($1, $2, $3)
           RETURNING id, email, name, created_at`,
          [payload.email, payload.name, passwordHash]
        );
        created = insertResult.rows[0];
      } catch (err) {
        if (
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code?: string }).code === "23505"
        ) {
          throw new HttpError(
            409,
            "EMAIL_ALREADY_EXISTS",
            "An account with that email already exists"
          );
        }
        throw err;
      }

      const token = signAccessToken({
        id: created.id,
        email: created.email,
        name: created.name,
      });

      res.status(201).json({
        token,
        user: created,
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  "/login",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const payload = loginSchema.parse(req.body);
      const result = await pool.query<UserRow>(
        `SELECT id, email, name, password_hash, created_at
         FROM users
         WHERE lower(email) = lower($1)
         LIMIT 1`,
        [payload.email]
      );

      if (result.rows.length === 0) {
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password"
        );
      }

      const userRow = result.rows[0];
      const matches = await verifyPassword(
        payload.password,
        userRow.password_hash
      );
      if (!matches) {
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password"
        );
      }

      const token = signAccessToken({
        id: userRow.id,
        email: userRow.email,
        name: userRow.name,
      });

      res.json({
        token,
        user: {
          id: userRow.id,
          email: userRow.email,
          name: userRow.name,
          created_at: userRow.created_at,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.get(
  "/me",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const result = await pool.query<{
        id: string;
        email: string;
        name: string;
        created_at: Date;
      }>(
        `SELECT id, email, name, created_at
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [authUser.id]
      );

      if (result.rows.length === 0) {
        throw new HttpError(401, "UNAUTHORIZED", "User account no longer exists");
      }

      res.json({ user: result.rows[0] });
    } catch (err) {
      next(err);
    }
  }
);

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
});

authRouter.patch(
  "/profile",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = updateProfileSchema.parse(req.body);

      const updated = await pool.query<{
        id: string;
        email: string;
        name: string;
        created_at: Date;
      }>(
        `UPDATE users
         SET name = $1
         WHERE id = $2
         RETURNING id, email, name, created_at`,
        [payload.name, authUser.id]
      );

      if (updated.rows.length === 0) {
        throw new HttpError(404, "USER_NOT_FOUND", "User account not found");
      }

      const user = updated.rows[0];
      const token = signAccessToken({
        id: user.id,
        email: user.email,
        name: user.name,
      });

      res.json({ token, user });
    } catch (err) {
      next(err);
    }
  }
);

const changePasswordSchema = z.object({
  current_password: z.string().min(1, "Current password is required").max(128),
  new_password: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128, "Password is too long"),
});

authRouter.post(
  "/change-password",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = changePasswordSchema.parse(req.body);

      const result = await pool.query<{ password_hash: string }>(
        "SELECT password_hash FROM users WHERE id = $1 LIMIT 1",
        [authUser.id]
      );
      if (result.rows.length === 0) {
        throw new HttpError(404, "USER_NOT_FOUND", "User account not found");
      }

      const valid = await verifyPassword(
        payload.current_password,
        result.rows[0].password_hash
      );
      if (!valid) {
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Current password is incorrect"
        );
      }

      const nextHash = await hashPassword(payload.new_password);
      await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [
        nextHash,
        authUser.id,
      ]);

      res.json({ updated: true });
    } catch (err) {
      next(err);
    }
  }
);

const deleteAccountSchema = z.object({
  password: z.string().min(1, "Password is required to delete account").max(128),
});

authRouter.delete(
  "/account",
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authUser = getAuthUser(req);
      const payload = deleteAccountSchema.parse(req.body);

      const userResult = await pool.query<{ password_hash: string }>(
        "SELECT password_hash FROM users WHERE id = $1 LIMIT 1",
        [authUser.id]
      );
      if (userResult.rows.length === 0) {
        throw new HttpError(404, "USER_NOT_FOUND", "User account not found");
      }

      const valid = await verifyPassword(
        payload.password,
        userResult.rows[0].password_hash
      );
      if (!valid) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect password");
      }

      const client = await pool.connect();
      let receiptsToDelete: Array<{ bucket: string; object_key: string }> = [];
      try {
        await client.query("BEGIN");

        const receiptRows = await client.query<{
          bucket: string;
          object_key: string;
        }>("SELECT bucket, object_key FROM receipts WHERE user_id = $1", [
          authUser.id,
        ]);
        receiptsToDelete = receiptRows.rows;

        await client.query(
          `DELETE FROM settlement_allocations
           WHERE debt_item_id IN (
             SELECT id FROM debt_items WHERE user_id = $1
           )`,
          [authUser.id]
        );
        await client.query("DELETE FROM settlements WHERE user_id = $1", [
          authUser.id,
        ]);
        await client.query("DELETE FROM receipts WHERE user_id = $1", [
          authUser.id,
        ]);
        await client.query("DELETE FROM users WHERE id = $1", [authUser.id]);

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

      res.json({ deleted: true });
    } catch (err) {
      next(err);
    }
  }
);
