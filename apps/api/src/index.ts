import "dotenv/config";
import cors from "cors";
import express, { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { assertAuthConfig, requireAuth } from "./auth";
import { HttpError, pool } from "./db";
import { authRouter } from "./routes/auth";
import { friendsRouter } from "./routes/friends";
import { itemsRouter } from "./routes/items";
import { receiptsRouter } from "./routes/receipts";
import { settlementsRouter } from "./routes/settlements";

assertAuthConfig();

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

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

  if (
    typeof err === "object" &&
    err !== null &&
    "type" in err &&
    (err as { type?: string }).type === "entity.parse.failed"
  ) {
    res.status(400).json({
      error: "INVALID_JSON",
      message: "Malformed JSON request body",
    });
    return;
  }

  console.error("Unhandled API error:", err);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "An unexpected error occurred",
  });
});

const port = Number(process.env.PORT) || 4000;
const server = app.listen(port, "0.0.0.0", () => {
  console.log(`Slipt API listening on http://0.0.0.0:${port}`);
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down Slipt API...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
