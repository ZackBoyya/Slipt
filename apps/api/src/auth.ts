import crypto from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { HttpError } from "./db";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_PARAMS: crypto.ScryptOptions = { N: 16384, r: 8, p: 1 };
const DEFAULT_JWT_EXPIRES_SECONDS = 30 * 24 * 60 * 60; // 30 days
const DEV_FALLBACK_SECRET = "slipt-dev-only-jwt-secret-do-not-use-in-prod";

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 24) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "JWT_SECRET environment variable must be set (minimum 24 characters) in production."
    );
  }
  return DEV_FALLBACK_SECRET;
}

export function assertAuthConfig(): void {
  void getJwtSecret();
}

function getJwtExpiresSeconds(): number {
  const parsed = Number(process.env.JWT_EXPIRES_SECONDS);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_JWT_EXPIRES_SECONDS;
}

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: crypto.ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) {
        reject(err);
      } else {
        resolve(derivedKey);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(
    password,
    salt,
    SCRYPT_KEY_LENGTH,
    SCRYPT_PARAMS
  );
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

const DUMMY_PASSWORD_HASH = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) {
    return false;
  }
  const expectedBuf = Buffer.from(hexDigest, "hex");
  const actualBuf = await scryptAsync(
    password,
    salt,
    expectedBuf.length,
    SCRYPT_PARAMS
  );
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Runs scrypt even when the user does not exist so login response timing
 * does not leak whether an email address is registered.
 */
export async function verifyPasswordOrDummy(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash) {
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    return false;
  }
  return verifyPassword(password, storedHash);
}

function base64UrlEncode(value: string | Buffer): string {
  return Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Buffer {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const remainder = padded.length % 4;
  const normalized =
    remainder === 0 ? padded : `${padded}${"=".repeat(4 - remainder)}`;
  return Buffer.from(normalized, "base64");
}

function signHmacSha256(data: string, secret: string): Buffer {
  return crypto.createHmac("sha256", secret).update(data).digest();
}

export function signAccessToken(user: AuthUser): string {
  const secret = getJwtSecret();
  const nowSeconds = Math.floor(Date.now() / 1000);
  const headerSegment = base64UrlEncode(
    JSON.stringify({ alg: "HS256", typ: "JWT" })
  );
  const payloadSegment = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      iat: nowSeconds,
      exp: nowSeconds + getJwtExpiresSeconds(),
    })
  );
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signatureSegment = base64UrlEncode(
    signHmacSha256(signingInput, secret)
  );
  return `${signingInput}.${signatureSegment}`;
}

export function verifyAccessToken(token: string): AuthUser {
  const secret = getJwtSecret();
  const segments = token.split(".");
  if (segments.length !== 3) {
    throw new HttpError(401, "UNAUTHORIZED", "Invalid authentication token");
  }
  const [headerSegment, payloadSegment, signatureSegment] = segments;

  let header: { alg?: string; typ?: string };
  let payload: { sub?: unknown; email?: unknown; name?: unknown; exp?: unknown };
  try {
    header = JSON.parse(base64UrlDecode(headerSegment).toString("utf8"));
    payload = JSON.parse(base64UrlDecode(payloadSegment).toString("utf8"));
  } catch {
    throw new HttpError(401, "UNAUTHORIZED", "Malformed authentication token");
  }

  if (header.alg !== "HS256") {
    throw new HttpError(401, "UNAUTHORIZED", "Unsupported token algorithm");
  }

  const expectedSig = signHmacSha256(
    `${headerSegment}.${payloadSegment}`,
    secret
  );
  const actualSig = base64UrlDecode(signatureSegment);
  if (
    expectedSig.length !== actualSig.length ||
    !crypto.timingSafeEqual(expectedSig, actualSig)
  ) {
    throw new HttpError(401, "UNAUTHORIZED", "Invalid token signature");
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication token expired");
  }

  if (
    typeof payload.sub !== "string" ||
    typeof payload.email !== "string" ||
    typeof payload.name !== "string"
  ) {
    throw new HttpError(401, "UNAUTHORIZED", "Invalid token claims");
  }

  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
  };
}

export function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next(new HttpError(401, "UNAUTHORIZED", "Authentication required"));
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    next(new HttpError(401, "UNAUTHORIZED", "Authentication required"));
    return;
  }

  try {
    (req as AuthenticatedRequest).authUser = verifyAccessToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

export function getAuthUser(req: Request): AuthUser {
  const user = (req as AuthenticatedRequest).authUser;
  if (!user) {
    throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
  }
  return user;
}
