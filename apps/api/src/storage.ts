import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const MAX_CLIENT_CACHE_SIZE = 16;
const ensuredBuckets = new Set<string>();
const clientCache = new Map<string, S3Client>();

function getInternalEndpoint(): string {
  return (process.env.S3_ENDPOINT || "http://localhost:9000").replace(
    /\/+$/,
    ""
  );
}

function getConfiguredPublicEndpoint(): string {
  return (
    process.env.S3_PUBLIC_ENDPOINT ||
    process.env.S3_ENDPOINT ||
    "http://localhost:9000"
  ).replace(/\/+$/, "");
}

function getRegion(): string {
  return process.env.S3_REGION || "auto";
}

function getAccessKey(): string {
  return process.env.S3_ACCESS_KEY || "minioadmin";
}

function getSecretKey(): string {
  return process.env.S3_SECRET_KEY || "minioadmin123";
}

function shouldForcePathStyle(): boolean {
  return process.env.S3_FORCE_PATH_STYLE !== "false";
}

function getUploadExpiresSeconds(): number {
  const parsed = Number(process.env.S3_UPLOAD_EXPIRES_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 900;
}

function getDownloadExpiresSeconds(): number {
  const parsed = Number(process.env.S3_DOWNLOAD_EXPIRES_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 3600;
}

/**
 * Resolves the S3 endpoint used for SigV4 presigning.
 * For local MinIO hostnames (localhost, 127.0.0.1, minio), rewrites the
 * hostname to match the caller's request Host header (e.g. 10.0.2.2 from
 * Android Emulator or a LAN IP from a physical phone) so SigV4 Host
 * verification matches. External endpoints (e.g. Cloudflare R2) are untouched.
 */
export function resolvePublicEndpoint(requestHost?: string): string {
  const configured = getConfiguredPublicEndpoint();
  try {
    const endpointUrl = new URL(configured);
    const localHosts = new Set(["localhost", "127.0.0.1", "minio"]);
    if (localHosts.has(endpointUrl.hostname) && requestHost) {
      const callerUrl = new URL(`http://${requestHost}`);
      if (callerUrl.hostname) {
        endpointUrl.hostname = callerUrl.hostname;
      }
    }
    return endpointUrl.origin;
  } catch {
    return configured;
  }
}

function getS3Client(endpoint: string): S3Client {
  const cached = clientCache.get(endpoint);
  if (cached) {
    return cached;
  }

  const client = new S3Client({
    region: getRegion(),
    endpoint,
    forcePathStyle: shouldForcePathStyle(),
    credentials: {
      accessKeyId: getAccessKey(),
      secretAccessKey: getSecretKey(),
    },
    // Avoid mandatory CRC32 checksum query params on presigned PUT URLs so
    // mobile fetch(uri, { method: "PUT", body: blob }) works on MinIO & R2.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  if (clientCache.size >= MAX_CLIENT_CACHE_SIZE) {
    const oldestKey = clientCache.keys().next().value;
    if (oldestKey) {
      clientCache.delete(oldestKey);
    }
  }
  clientCache.set(endpoint, client);
  return client;
}

function isBucketNotFoundError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) {
    return false;
  }
  const e = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    e.$metadata?.httpStatusCode === 404 ||
    e.name === "NotFound" ||
    e.name === "NoSuchBucket" ||
    e.Code === "NoSuchBucket"
  );
}

/**
 * Ensures the target bucket exists privately (no public bucket policy).
 * Gracefully logs and continues if storage is unreachable or scoped R2 tokens
 * do not grant HeadBucket permission.
 */
export async function ensureBucketExists(bucket: string): Promise<void> {
  if (ensuredBuckets.has(bucket)) {
    return;
  }

  const internalClient = getS3Client(getInternalEndpoint());
  try {
    await internalClient.send(new HeadBucketCommand({ Bucket: bucket }));
    ensuredBuckets.add(bucket);
  } catch (err) {
    if (isBucketNotFoundError(err)) {
      try {
        await internalClient.send(new CreateBucketCommand({ Bucket: bucket }));
        ensuredBuckets.add(bucket);
      } catch (createErr) {
        console.warn(
          `Could not auto-create bucket "${bucket}":`,
          createErr instanceof Error ? createErr.message : createErr
        );
      }
      return;
    }

    console.warn(
      `Could not verify bucket "${bucket}" via HeadBucket:`,
      err instanceof Error ? err.message : err
    );
  }
}

export async function createPresignedUploadUrl(opts: {
  bucket: string;
  objectKey: string;
  mimeType: string;
  requestHost?: string;
}): Promise<{ uploadUrl: string; expiresInSeconds: number }> {
  await ensureBucketExists(opts.bucket);
  const endpoint = resolvePublicEndpoint(opts.requestHost);
  const client = getS3Client(endpoint);
  const expiresInSeconds = getUploadExpiresSeconds();

  const command = new PutObjectCommand({
    Bucket: opts.bucket,
    Key: opts.objectKey,
    ContentType: opts.mimeType,
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: expiresInSeconds,
  });

  return { uploadUrl, expiresInSeconds };
}

export async function createPresignedDownloadUrl(opts: {
  bucket: string;
  objectKey: string;
  requestHost?: string;
}): Promise<string> {
  const endpoint = resolvePublicEndpoint(opts.requestHost);
  const client = getS3Client(endpoint);
  const expiresIn = getDownloadExpiresSeconds();

  const command = new GetObjectCommand({
    Bucket: opts.bucket,
    Key: opts.objectKey,
  });

  return getSignedUrl(client, command, { expiresIn });
}

export async function putStoredObject(opts: {
  bucket: string;
  objectKey: string;
  body: Buffer;
  mimeType: string;
}): Promise<void> {
  await ensureBucketExists(opts.bucket);
  const internalClient = getS3Client(getInternalEndpoint());
  await internalClient.send(
    new PutObjectCommand({
      Bucket: opts.bucket,
      Key: opts.objectKey,
      Body: opts.body,
      ContentType: opts.mimeType,
      ContentLength: opts.body.length,
    })
  );
}

export async function deleteStoredObject(
  bucket: string,
  objectKey: string
): Promise<void> {
  const internalClient = getS3Client(getInternalEndpoint());
  await internalClient.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: objectKey,
    })
  );
}
