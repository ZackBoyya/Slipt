import "dotenv/config";
import { Pool } from "pg";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://slipt:slipt_dev_password@localhost:5432/slipt_db";

export const pool = new Pool({
  connectionString,
  ...(process.env.DATABASE_SSL === "true"
    ? { ssl: { rejectUnauthorized: true } }
    : {}),
  max: 15,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
});

pool.on("error", (err) => {
  console.error("Unexpected idle PostgreSQL client error:", err);
});

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "HttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Converts SQL integer/bigint aggregates safely into JS integer cents
 * without permitting floating-point values or unsafe integer overflow.
 */
export function toSafeCents(value: string | number | null | undefined): number {
  if (value === null || value === undefined) {
    return 0;
  }
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new HttpError(
      500,
      "INVALID_INTEGER_CENTS",
      `Expected safe integer cents value, received ${String(value)}`
    );
  }
  return parsed;
}

export function getDefaultBucket(): string {
  return process.env.S3_BUCKET || "slipt-receipts";
}
