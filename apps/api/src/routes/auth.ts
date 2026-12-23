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
