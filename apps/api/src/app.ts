import crypto from "node:crypto";
import cors from "cors";
import express, { Express, NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { ZodError } from "zod";
import { requireAuth } from "./auth";
import { HttpError, pool } from "./db";
import { authRouter } from "./routes/auth";
import { friendsRouter } from "./routes/friends";
import { itemsRouter } from "./routes/items";
import { receiptsRouter } from "./routes/receipts";
import { settlementsRouter } from "./routes/settlements";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const RECEIPT_UPLOAD_PATH_PATTERN = /^\/receipts\/[^/]+\/file\/?$/;

export interface CreateAppOptions {
  authRateLimitWindowMs?: number;
  authRateLimitMax?: number;
  apiRateLimitWindowMs?: number;
  apiRateLimitMax?: number;
}

function buildCorsMiddleware() {
  const configured = process.env.CORS_ORIGINS?.trim();
  if (!configured) {
    return cors();
  }

  const allowedOrigins = new Set(
    configured
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0)
  );

  return cors({
    origin(origin, callback) {
      // Allow native mobile clients and curl requests without an Origin header.
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new HttpError(403, "CORS_DENIED", "Origin not allowed"));
    },
  });
}

function positiveEnvInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable("x-powered-by");
  // Trust the first proxy hop (e.g. Render) so req.ip and rate limits match clients.
  app.set("trust proxy", 1);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.get("x-request-id")?.trim();
    const requestId =
      incomingId && REQUEST_ID_PATTERN.test(incomingId)
        ? incomingId
        : crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    next();
  });

  app.use(helmet());
  app.use(buildCorsMiddleware());

  const defaultJsonParser = express.json({ limit: "100kb" });
  app.use((req: Request, res: Response, next: NextFunction) => {
    // Receipt base64 uploads are parsed directly on PUT /receipts/:id/file
    // *after* requireAuth so unauthenticated requests cannot buffer 15 MB.
    if (req.method === "PUT" && RECEIPT_UPLOAD_PATH_PATTERN.test(req.path)) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  // Healthcheck stays unauthenticated and exempt from rate limiting.
  app.get("/health", async (_req: Request, res: Response) => {
    try {
      await pool.query("SELECT 1");
      res.json({
        status: "ok",
        service: "slipt-api",
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error("Health check failed:", err);
      res.status(503).json({
        status: "error",
        service: "slipt-api",
        message: "Database connectivity check failed",
      });
    }
  });

  const apiLimiter = rateLimit({
    windowMs: options.apiRateLimitWindowMs ?? 15 * 60 * 1000,
    limit:
      options.apiRateLimitMax ?? positiveEnvInt("RATE_LIMIT_API_MAX", 300),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        error: "RATE_LIMITED",
        message: "Too many requests. Please try again later.",
      });
    },
  });

  const authLimiter = rateLimit({
    windowMs: options.authRateLimitWindowMs ?? 15 * 60 * 1000,
    limit:
      options.authRateLimitMax ?? positiveEnvInt("RATE_LIMIT_AUTH_MAX", 20),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        error: "RATE_LIMITED",
        message:
          "Too many authentication attempts. Please wait and try again.",
      });
    },
  });

  app.use("/auth", apiLimiter);
  app.use("/friends", apiLimiter);
  app.use("/items", apiLimiter);
  app.use("/receipts", apiLimiter);
  app.use("/settlements", apiLimiter);

  app.post("/auth/login", authLimiter);
  app.post("/auth/register", authLimiter);
  app.post("/auth/change-password", authLimiter);
  app.delete("/auth/account", authLimiter);

  app.use("/auth", authRouter);
  app.use("/friends", requireAuth, friendsRouter);
  app.use("/items", requireAuth, itemsRouter);
  app.use("/receipts", requireAuth, receiptsRouter);
  app.use("/settlements", requireAuth, settlementsRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: "NOT_FOUND",
      message: "Route not found",
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        message: "Invalid request payload or query parameters",
        details: err.flatten(),
      });
      return;
    }

    if (err instanceof HttpError) {
      res.status(err.statusCode).json({
        error: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    if (typeof err === "object" && err !== null && "type" in err) {
      const bodyParserType = (err as { type?: string }).type;
      if (bodyParserType === "entity.too.large") {
        res.status(413).json({
          error: "PAYLOAD_TOO_LARGE",
          message: "Request payload exceeds size limit",
        });
        return;
      }
      if (bodyParserType === "entity.parse.failed") {
        res.status(400).json({
          error: "INVALID_JSON",
          message: "Malformed JSON request body",
        });
        return;
      }
    }

    console.error(
      `Unhandled API error [requestId=${String(res.locals.requestId ?? "unknown")}]:`,
      err
    );
    res.status(500).json({
      error: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
    });
  });

  return app;
}
