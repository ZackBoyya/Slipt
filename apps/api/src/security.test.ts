import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { createApp } from "./app";
import {
  hashPassword,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  verifyPasswordOrDummy,
} from "./auth";
import { HttpError } from "./db";
import {
  decodeAndValidateReceiptBase64,
  detectReceiptMagicMimeType,
  isAllowedReceiptMimeType,
  MAX_RECEIPT_UPLOAD_BYTES,
  normalizeReceiptMimeType,
} from "./utils/receiptValidation";

const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_GIF = Buffer.from("GIF89a\x01\x00\x01\x00", "ascii");
const VALID_WEBP = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
]);
const VALID_PDF = Buffer.from("%PDF-1.7\n%test\n", "ascii");
const VALID_HEIC = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from("ftypheic", "ascii"),
]);

describe("receiptValidation", () => {
  it("normalizes MIME types and enforces the allowlist", () => {
    assert.equal(normalizeReceiptMimeType(" Image/JPG "), "image/jpeg");
    assert.equal(normalizeReceiptMimeType("IMAGE/PNG"), "image/png");
    assert.equal(isAllowedReceiptMimeType("image/jpg"), true);
    assert.equal(isAllowedReceiptMimeType("image/jpeg"), true);
    assert.equal(isAllowedReceiptMimeType("image/png"), true);
    assert.equal(isAllowedReceiptMimeType("image/webp"), true);
    assert.equal(isAllowedReceiptMimeType("image/gif"), true);
    assert.equal(isAllowedReceiptMimeType("image/heic"), true);
    assert.equal(isAllowedReceiptMimeType("image/heif"), true);
    assert.equal(isAllowedReceiptMimeType("application/pdf"), true);

    assert.equal(isAllowedReceiptMimeType("text/html"), false);
    assert.equal(isAllowedReceiptMimeType("application/javascript"), false);
    assert.equal(isAllowedReceiptMimeType("image/svg+xml"), false);
  });

  it("detects valid magic bytes for all allowed receipt formats", () => {
    assert.equal(detectReceiptMagicMimeType(VALID_JPEG), "image/jpeg");
    assert.equal(detectReceiptMagicMimeType(VALID_PNG), "image/png");
    assert.equal(detectReceiptMagicMimeType(VALID_GIF), "image/gif");
    assert.equal(detectReceiptMagicMimeType(VALID_WEBP), "image/webp");
    assert.equal(detectReceiptMagicMimeType(VALID_PDF), "application/pdf");
    assert.equal(detectReceiptMagicMimeType(VALID_HEIC), "image/heic");
    assert.equal(
      detectReceiptMagicMimeType(Buffer.from("<script>alert(1)</script>")),
      null
    );
  });

  it("decodes valid data-URI and raw base64 payloads", () => {
    const raw = decodeAndValidateReceiptBase64(VALID_PNG.toString("base64"));
    assert.equal(raw.detectedMimeType, "image/png");
    assert.deepEqual(raw.buffer, VALID_PNG);

    const dataUri = decodeAndValidateReceiptBase64(
      `data:image/jpeg;base64,${VALID_JPEG.toString("base64")}`
    );
    assert.equal(dataUri.detectedMimeType, "image/jpeg");
    assert.deepEqual(dataUri.buffer, VALID_JPEG);
  });

  it("rejects fake-JPEG HTML payloads and invalid base64", () => {
    const htmlBase64 = Buffer.from("<html><body>bad</body></html>").toString(
      "base64"
    );
    assert.throws(
      () => decodeAndValidateReceiptBase64(`data:image/jpeg;base64,${htmlBase64}`),
      (err: unknown) =>
        err instanceof HttpError &&
        err.statusCode === 400 &&
        err.code === "INVALID_RECEIPT_FILE"
    );

    assert.throws(
      () => decodeAndValidateReceiptBase64("not!!valid$$base64"),
      (err: unknown) =>
        err instanceof HttpError &&
        err.statusCode === 400 &&
        err.code === "INVALID_RECEIPT_FILE"
    );
  });

  it("rejects empty and oversized (>10 MB) receipt payloads", () => {
    assert.throws(
      () => decodeAndValidateReceiptBase64("   "),
      (err: unknown) =>
        err instanceof HttpError &&
        err.statusCode === 400 &&
        err.code === "EMPTY_RECEIPT_FILE"
    );

    const oversized = Buffer.alloc(MAX_RECEIPT_UPLOAD_BYTES + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    assert.throws(
      () => decodeAndValidateReceiptBase64(oversized.toString("base64")),
      (err: unknown) =>
        err instanceof HttpError &&
        err.statusCode === 400 &&
        err.code === "RECEIPT_TOO_LARGE"
    );
  });
});

describe("auth crypto helpers", () => {
  it("hashes and verifies passwords with timing-safe dummy fallback", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    assert.equal(
      await verifyPassword("correct-horse-battery-staple", hash),
      true
    );
    assert.equal(await verifyPassword("wrong-password", hash), false);
    assert.equal(
      await verifyPasswordOrDummy("wrong-password", null),
      false
    );
    assert.equal(
      await verifyPasswordOrDummy("correct-horse-battery-staple", hash),
      true
    );
  });

  it("signs, verifies, and rejects tampered JWTs", () => {
    const user = {
      id: "11111111-1111-4111-8111-111111111111",
      email: "tester@slipt.app",
      name: "Slipt Tester",
    };
    const token = signAccessToken(user);
    assert.deepEqual(verifyAccessToken(token), user);

    const parts = token.split(".");
    const tamperedSig =
      parts[2].slice(0, -1) + (parts[2].endsWith("a") ? "b" : "a");
    assert.throws(
      () => verifyAccessToken(`${parts[0]}.${parts[1]}.${tamperedSig}`),
      (err: unknown) =>
        err instanceof HttpError &&
        err.statusCode === 401 &&
        err.code === "UNAUTHORIZED"
    );
  });
});

describe("HTTP security middleware", () => {
  let server: http.Server;
  let baseUrl: string;
  let testToken: string;

  before(async () => {
    const app = createApp({
      authRateLimitWindowMs: 60_000,
      authRateLimitMax: 3,
      apiRateLimitWindowMs: 60_000,
      apiRateLimitMax: 50,
    });
    testToken = signAccessToken({
      id: "22222222-2222-4222-8222-222222222222",
      email: "upload-test@slipt.app",
      name: "Upload Tester",
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("sets Helmet headers, hides x-powered-by, and echoes/generates x-request-id", async () => {
    const generated = await fetch(`${baseUrl}/does-not-exist`, {
      headers: { "X-Forwarded-For": "203.0.113.10" },
    });
    assert.equal(generated.status, 404);
    assert.equal(generated.headers.get("x-content-type-options"), "nosniff");
    assert.ok(generated.headers.get("x-frame-options"));
    assert.equal(generated.headers.get("x-powered-by"), null);
    assert.ok(generated.headers.get("x-request-id"));

    const customId = "req-test-12345";
    const echoed = await fetch(`${baseUrl}/does-not-exist`, {
      headers: {
        "X-Forwarded-For": "203.0.113.10",
        "X-Request-Id": customId,
      },
    });
    assert.equal(echoed.headers.get("x-request-id"), customId);
  });

  it("returns 400 INVALID_JSON on malformed JSON", async () => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "203.0.113.20",
      },
      body: "{bad-json",
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "INVALID_JSON");
  });

  it("enforces the global 100kb JSON limit on normal routes", async () => {
    const oversizedBody = JSON.stringify({
      email: "a@b.co",
      password: "x".repeat(130 * 1024),
    });
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "203.0.113.30",
      },
      body: oversizedBody,
    });
    assert.equal(res.status, 413);
    const body = (await res.json()) as { error: string };
    assert.equal(body.error, "PAYLOAD_TOO_LARGE");
  });

  it("blocks unauthenticated >120KB PUT /receipts/:id/file with 401 and allows authenticated route-level 15mb parsing", async () => {
    const receiptId = "33333333-3333-4333-8333-333333333333";
    const largeInvalidPayload = JSON.stringify({
      base64: Buffer.from("X".repeat(130 * 1024)).toString("base64"),
    });

    const unauth = await fetch(`${baseUrl}/receipts/${receiptId}/file`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "203.0.113.40",
      },
      body: largeInvalidPayload,
    });
    assert.equal(unauth.status, 401);
    const unauthBody = (await unauth.json()) as { error: string };
    assert.equal(unauthBody.error, "UNAUTHORIZED");

    const authed = await fetch(`${baseUrl}/receipts/${receiptId}/file`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${testToken}`,
        "X-Forwarded-For": "203.0.113.40",
      },
      body: largeInvalidPayload,
    });
    assert.equal(authed.status, 400);
    const authedBody = (await authed.json()) as { error: string };
    assert.equal(authedBody.error, "INVALID_RECEIPT_FILE");
  });

  it("rate-limits auth endpoints per forwarded client IP (trust proxy: 1)", async () => {
    const sendEmptyLogin = (ip: string) =>
      fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": ip,
        },
        body: "{}",
      });

    // Three requests from 203.0.113.50 hit Zod validation (400), consuming quota.
    for (let i = 0; i < 3; i += 1) {
      const r = await sendEmptyLogin("203.0.113.50");
      assert.equal(r.status, 400);
    }

    // Fourth request from the same forwarded IP must be rate-limited.
    const blocked = await sendEmptyLogin("203.0.113.50");
    assert.equal(blocked.status, 429);
    assert.ok(blocked.headers.get("ratelimit"));
    const blockedBody = (await blocked.json()) as { error: string };
    assert.equal(blockedBody.error, "RATE_LIMITED");

    // Different forwarded IP must remain unblocked.
    const otherIp = await sendEmptyLogin("203.0.113.51");
    assert.equal(otherIp.status, 400);
  });
});
