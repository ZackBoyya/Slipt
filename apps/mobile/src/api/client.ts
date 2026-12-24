export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:4000"
).replace(/\/+$/, "");

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export type DebtItemStatus = "open" | "partial" | "settled";

let currentAccessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  currentAccessToken = token;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export interface Friend {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
  open_cents: number;
  open_items_count: number;
}

export interface LinkedReceipt {
  settlement_id: string;
  allocated_cents: number;
  settled_at: string;
  receipt_id: string | null;
  bucket: string | null;
  object_key: string | null;
  original_filename: string | null;
  mime_type: string | null;
  uploaded_at?: string | null;
  preview_url: string | null;
}

export interface DebtItem {
  id: string;
  friend_id: string;
  friend_name: string;
  title: string;
  note: string | null;
  currency: string;
  amount_cents: number;
  allocated_cents: number;
  remaining_cents: number;
  status: DebtItemStatus;
  borrowed_at: string;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
  receipts: LinkedReceipt[];
}

export interface ReceiptRecord {
  id: string;
  friend_id: string | null;
  bucket: string;
  object_key: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number | null;
  sha256: string | null;
  uploaded_at: string | null;
  created_at: string;
  preview_url: string;
}

export interface ReceiptUploadTarget {
  bucket: string;
  object_key: string;
  method: "PUT";
  upload_url: string;
  headers: Record<string, string>;
}

export interface RegisterReceiptResponse {
  receipt: ReceiptRecord;
  upload_target: ReceiptUploadTarget;
}

export interface SettlementAllocationInput {
  debt_item_id: string;
  allocated_cents: number;
}

export interface CreateSettlementPayload {
  friend_id: string;
  receipt_id?: string | null;
  currency?: string;
  paid_amount_cents: number;
  note?: string | null;
  allocations: SettlementAllocationInput[];
}

export interface SettlementResponse {
  settlement: {
    id: string;
    friend_id: string | null;
    receipt_id: string | null;
    currency: string;
    paid_amount_cents: number;
    note: string | null;
    settled_at: string;
    created_at: string;
  };
  allocations: Array<{
    id: string;
    settlement_id: string;
    debt_item_id: string;
    allocated_cents: number;
    created_at: string;
  }>;
  updated_items: Array<{
    id: string;
    status: DebtItemStatus;
    amount_cents: number;
    allocated_cents: number;
    remaining_cents: number;
    settled_at: string | null;
  }>;
}

interface ApiErrorBody {
  error?: string;
  message?: string;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  authOptions: { skipUnauthorizedCallback?: boolean } = {}
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(currentAccessToken
        ? { Authorization: `Bearer ${currentAccessToken}` }
        : {}),
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const errorBody = (await response.json()) as ApiErrorBody;
      if (errorBody.message) {
        message = errorBody.message;
      }
      if (errorBody.error) {
        code = errorBody.error;
      }
    } catch {
      // Keep fallback status message when body is not JSON.
    }
    if (
      response.status === 401 &&
      !authOptions.skipUnauthorizedCallback &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }
    throw new ApiError(response.status, message, code);
  }

  return (await response.json()) as T;
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedCallback: true }
  );
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedCallback: true }
  );
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>(
    "/auth/me",
    {},
    { skipUnauthorizedCallback: true }
  );
  return data.user;
}

export async function updateProfile(payload: {
  name: string;
}): Promise<AuthResponse> {
  return requestJson<AuthResponse>("/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function changePassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<void> {
  await requestJson<{ updated: boolean }>(
    "/auth/change-password",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedCallback: true }
  );
}

export async function deleteAccount(payload: {
  password: string;
}): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    "/auth/account",
    {
      method: "DELETE",
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedCallback: true }
  );
}

export async function checkServerHealth(): Promise<{
  status: string;
  timestamp: string;
}> {
  return requestJson<{ status: string; timestamp: string }>(
    "/health",
    {},
    { skipUnauthorizedCallback: true }
  );
}

export async function listFriends(): Promise<Friend[]> {
  const data = await requestJson<{ friends: Friend[] }>("/friends");
  return data.friends;
}

export async function getFriend(friendId: string): Promise<Friend> {
  const data = await requestJson<{ friend: Friend }>(
    `/friends/${encodeURIComponent(friendId)}`
  );
  return data.friend;
}

export async function createFriend(payload: {
  name: string;
  phone?: string;
  email?: string;
}): Promise<Friend> {
  const data = await requestJson<{ friend: Friend }>("/friends", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.friend;
}

export async function updateFriend(
  friendId: string,
  payload: {
    name: string;
    phone?: string | null;
    email?: string | null;
  }
): Promise<Friend> {
  const data = await requestJson<{ friend: Friend }>(
    `/friends/${encodeURIComponent(friendId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.friend;
}

export async function deleteFriend(friendId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/friends/${encodeURIComponent(friendId)}`,
    { method: "DELETE" }
  );
}

export async function listItems(filters?: {
  friend_id?: string;
  status?: DebtItemStatus;
}): Promise<DebtItem[]> {
  const query = new URLSearchParams();
  if (filters?.friend_id) {
    query.set("friend_id", filters.friend_id);
  }
  if (filters?.status) {
    query.set("status", filters.status);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const data = await requestJson<{ items: DebtItem[] }>(`/items${suffix}`);
  return data.items;
}

export async function createItem(payload: {
  friend_id: string;
  title: string;
  amount_cents: number;
  note?: string;
  currency?: string;
}): Promise<DebtItem> {
  const data = await requestJson<{ item: DebtItem }>("/items", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return data.item;
}

export async function updateItem(
  itemId: string,
  payload: {
    title?: string;
    amount_cents?: number;
    note?: string | null;
  }
): Promise<DebtItem> {
  const data = await requestJson<{ item: DebtItem }>(
    `/items/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
  return data.item;
}

export async function deleteItem(itemId: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(
    `/items/${encodeURIComponent(itemId)}`,
    { method: "DELETE" }
  );
}

export async function uploadReceiptBase64(
  receiptId: string,
  base64: string
): Promise<ReceiptRecord> {
  const data = await requestJson<{ receipt: ReceiptRecord }>(
    `/receipts/${encodeURIComponent(receiptId)}/file`,
    {
      method: "PUT",
      body: JSON.stringify({ base64 }),
    }
  );
  return data.receipt;
}

export async function registerReceipt(payload: {
  friend_id?: string;
  original_filename: string;
  mime_type: string;
  size_bytes?: number;
}): Promise<RegisterReceiptResponse> {
  return requestJson<RegisterReceiptResponse>("/receipts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Attempts a direct binary PUT of the picked receipt image to the upload target
 * (MinIO / Cloudflare R2). Returns true if uploaded, false if skipped/unreachable
 * so metadata registration and settlement still proceed in local dev setups.
 */
export async function uploadReceiptToTarget(
  localUri: string,
  uploadTarget: ReceiptUploadTarget
): Promise<boolean> {
  try {
    const fileRes = await fetch(localUri);
    const blob = await fileRes.blob();
    const putRes = await fetch(uploadTarget.upload_url, {
      method: uploadTarget.method,
      headers: uploadTarget.headers,
      body: blob,
    });
    return putRes.ok;
  } catch {
    return false;
  }
}

export async function createSettlement(
  payload: CreateSettlementPayload
): Promise<SettlementResponse> {
  return requestJson<SettlementResponse>("/settlements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
