export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:4000"
).replace(/\/+$/, "");

export type DebtItemStatus = "open" | "partial" | "settled";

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

async function requestJson<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errorBody = (await response.json()) as ApiErrorBody;
      if (errorBody.message) {
        message = errorBody.message;
      }
    } catch {
      // Keep fallback status message when body is not JSON.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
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
