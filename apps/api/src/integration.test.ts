import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { createApp } from "./app";
import { pool } from "./db";

interface JsonResponse<T = Record<string, unknown>> {
  status: number;
  headers: Headers;
  body: T;
}

describe("Slipt API Postgres integration", () => {
  let server: http.Server;
  let baseUrl: string;
  const runId = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const createdEmails: string[] = [];

  async function request<T = Record<string, unknown>>(
    method: string,
    path: string,
    opts?: { token?: string; body?: unknown }
  ): Promise<JsonResponse<T>> {
    const headers: Record<string, string> = {};
    if (opts?.token) {
      headers.Authorization = `Bearer ${opts.token}`;
    }
    if (opts?.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const body = (await res.json()) as T;
    return { status: res.status, headers: res.headers, body };
  }

  before(async () => {
    const app = createApp({
      authRateLimitWindowMs: 60_000,
      authRateLimitMax: 100,
      apiRateLimitWindowMs: 60_000,
      apiRateLimitMax: 1000,
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (createdEmails.length > 0) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const users = await client.query<{ id: string }>(
          "SELECT id FROM users WHERE lower(email) = ANY($1::text[])",
          [createdEmails.map((e) => e.toLowerCase())]
        );
        const userIds = users.rows.map((u) => u.id);
        if (userIds.length > 0) {
          await client.query(
            `DELETE FROM settlement_allocations
             WHERE debt_item_id IN (
               SELECT id FROM debt_items WHERE user_id = ANY($1::uuid[])
             )`,
            [userIds]
          );
          await client.query(
            "DELETE FROM settlements WHERE user_id = ANY($1::uuid[])",
            [userIds]
          );
          await client.query(
            "DELETE FROM receipts WHERE user_id = ANY($1::uuid[])",
            [userIds]
          );
          await client.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
            userIds,
          ]);
        }
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        console.error("Failed to clean up integration test users:", err);
      } finally {
        client.release();
      }
    }

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await pool.end();
  });

  it("serves /health with Helmet and request-id headers", async () => {
    const res = await request<{ status: string; service: string }>(
      "GET",
      "/health"
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
    assert.equal(res.body.service, "slipt-api");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.ok(res.headers.get("x-request-id"));
  });

  it("runs full auth, tenant isolation, receipt validation, atomic FOR UPDATE settlement, and CRUD deletion flows", async () => {
    const emailA = `ci-a-${runId}@slipt.test`;
    const emailB = `ci-b-${runId}@slipt.test`;
    createdEmails.push(emailA, emailB);

    // 1. Register A & duplicate email rejection
    const regA = await request<{ token: string; user: { id: string; name: string } }>(
      "POST",
      "/auth/register",
      {
        body: {
          name: "Alice Tester",
          email: emailA,
          password: "InitialPassword123!",
        },
      }
    );
    assert.equal(regA.status, 201);
    const tokenA = regA.body.token;
    assert.ok(tokenA);

    const dupA = await request<{ error: string }>("POST", "/auth/register", {
      body: {
        name: "Alice Dup",
        email: emailA.toUpperCase(),
        password: "InitialPassword123!",
      },
    });
    assert.equal(dupA.status, 409);
    assert.equal(dupA.body.error, "EMAIL_ALREADY_EXISTS");

    // 2. Login checks (valid, wrong password, unknown email)
    const loginBadPw = await request<{ error: string }>("POST", "/auth/login", {
      body: { email: emailA, password: "WrongPassword!" },
    });
    assert.equal(loginBadPw.status, 401);
    assert.equal(loginBadPw.body.error, "INVALID_CREDENTIALS");

    const loginUnknown = await request<{ error: string }>(
      "POST",
      "/auth/login",
      {
        body: {
          email: `nobody-${runId}@slipt.test`,
          password: "WrongPassword!",
        },
      }
    );
    assert.equal(loginUnknown.status, 401);
    assert.equal(loginUnknown.body.error, "INVALID_CREDENTIALS");

    const loginOk = await request<{ token: string }>("POST", "/auth/login", {
      body: { email: emailA, password: "InitialPassword123!" },
    });
    assert.equal(loginOk.status, 200);

    // 3. Profile & password update
    const me = await request<{ user: { email: string } }>("GET", "/auth/me", {
      token: tokenA,
    });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, emailA);

    const patchedProfile = await request<{ user: { name: string } }>(
      "PATCH",
      "/auth/profile",
      { token: tokenA, body: { name: "Alice Updated" } }
    );
    assert.equal(patchedProfile.status, 200);
    assert.equal(patchedProfile.body.user.name, "Alice Updated");

    const changedPw = await request<{ updated: boolean }>(
      "POST",
      "/auth/change-password",
      {
        token: tokenA,
        body: {
          current_password: "InitialPassword123!",
          new_password: "UpdatedPassword456!",
        },
      }
    );
    assert.equal(changedPw.status, 200);
    assert.equal(changedPw.body.updated, true);

    const oldPwFail = await request("POST", "/auth/login", {
      body: { email: emailA, password: "InitialPassword123!" },
    });
    assert.equal(oldPwFail.status, 401);

    const newPwOk = await request("POST", "/auth/login", {
      body: { email: emailA, password: "UpdatedPassword456!" },
    });
    assert.equal(newPwOk.status, 200);

    // 4. Register User B for tenant isolation checks
    const regB = await request<{ token: string }>("POST", "/auth/register", {
      body: {
        name: "Bob Tester",
        email: emailB,
        password: "BobPassword123!",
      },
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.body.token;

    // 5. Friend & item creation (integer cents)
    const friendRes = await request<{ friend: { id: string; open_cents: number } }>(
      "POST",
      "/friends",
      {
        token: tokenA,
        body: { name: "Aiman", phone: "+60123456789" },
      }
    );
    assert.equal(friendRes.status, 201);
    const friendId = friendRes.body.friend.id;
    assert.equal(friendRes.body.friend.open_cents, 0);

    const itemRes = await request<{
      item: {
        id: string;
        amount_cents: number;
        allocated_cents: number;
        remaining_cents: number;
        status: string;
      };
    }>("POST", "/items", {
      token: tokenA,
      body: {
        friend_id: friendId,
        title: "Nasi Lemak Lunch",
        amount_cents: 2500,
        currency: "MYR",
      },
    });
    assert.equal(itemRes.status, 201);
    const itemId = itemRes.body.item.id;
    assert.equal(itemRes.body.item.amount_cents, 2500);
    assert.equal(itemRes.body.item.allocated_cents, 0);
    assert.equal(itemRes.body.item.remaining_cents, 2500);
    assert.equal(itemRes.body.item.status, "open");

    const extraItemRes = await request<{ item: { id: string } }>(
      "POST",
      "/items",
      {
        token: tokenA,
        body: {
          friend_id: friendId,
          title: "Teh Tarik",
          amount_cents: 450,
          currency: "MYR",
        },
      }
    );
    assert.equal(extraItemRes.status, 201);
    const extraItemId = extraItemRes.body.item.id;

    // 6. Receipt MIME allowlist + magic bytes check (no MinIO required)
    const badMime = await request<{ error: string }>("POST", "/receipts", {
      token: tokenA,
      body: {
        friend_id: friendId,
        original_filename: "evil.html",
        mime_type: "text/html",
      },
    });
    assert.equal(badMime.status, 400);
    assert.equal(badMime.body.error, "VALIDATION_ERROR");

    const receiptRes = await request<{
      receipt: { id: string; preview_url: string };
      upload_target: { upload_url: string; method: string };
    }>("POST", "/receipts", {
      token: tokenA,
      body: {
        friend_id: friendId,
        original_filename: "duitnow-slip.jpg",
        mime_type: "image/jpeg",
      },
    });
    assert.equal(receiptRes.status, 201);
    const receiptId = receiptRes.body.receipt.id;
    assert.ok(receiptRes.body.receipt.preview_url);
    assert.ok(receiptRes.body.upload_target.upload_url);

    const fakeUpload = await request<{ error: string }>(
      "PUT",
      `/receipts/${receiptId}/file`,
      {
        token: tokenA,
        body: {
          base64: Buffer.from("<html>not-an-image</html>").toString("base64"),
        },
      }
    );
    assert.equal(fakeUpload.status, 400);
    assert.equal(fakeUpload.body.error, "INVALID_RECEIPT_FILE");

    // 7. Tenant isolation: User B cannot access or mutate User A's records
    assert.equal(
      (await request("GET", `/friends/${friendId}`, { token: tokenB })).status,
      404
    );
    assert.equal(
      (
        await request("PATCH", `/friends/${friendId}`, {
          token: tokenB,
          body: { name: "Hijacked" },
        })
      ).status,
      404
    );
    assert.equal(
      (await request("DELETE", `/friends/${friendId}`, { token: tokenB }))
        .status,
      404
    );
    assert.equal(
      (
        await request("PATCH", `/items/${itemId}`, {
          token: tokenB,
          body: { title: "Hijacked" },
        })
      ).status,
      404
    );
    assert.equal(
      (await request("DELETE", `/items/${itemId}`, { token: tokenB })).status,
      404
    );
    assert.equal(
      (await request("GET", `/receipts/${receiptId}`, { token: tokenB }))
        .status,
      404
    );
    assert.equal(
      (
        await request("POST", "/settlements", {
          token: tokenB,
          body: {
            friend_id: friendId,
            currency: "MYR",
            paid_amount_cents: 100,
            allocations: [{ debt_item_id: itemId, allocated_cents: 100 }],
          },
        })
      ).status,
      404
    );

    // 8. Settlement integrity & concurrency (FOR UPDATE)
    const sumMismatch = await request<{ error: string }>(
      "POST",
      "/settlements",
      {
        token: tokenA,
        body: {
          friend_id: friendId,
          currency: "MYR",
          paid_amount_cents: 900,
          allocations: [{ debt_item_id: itemId, allocated_cents: 1000 }],
        },
      }
    );
    assert.equal(sumMismatch.status, 400);
    assert.equal(sumMismatch.body.error, "ALLOCATION_SUM_MISMATCH");

    const partial = await request<{
      updated_items: Array<{ status: string; remaining_cents: number }>;
    }>("POST", "/settlements", {
      token: tokenA,
      body: {
        friend_id: friendId,
        receipt_id: receiptId,
        currency: "MYR",
        paid_amount_cents: 1000,
        allocations: [{ debt_item_id: itemId, allocated_cents: 1000 }],
      },
    });
    assert.equal(partial.status, 201);
    assert.equal(partial.body.updated_items[0].status, "partial");
    assert.equal(partial.body.updated_items[0].remaining_cents, 1500);

    const belowAllocated = await request<{ error: string }>(
      "PATCH",
      `/items/${itemId}`,
      { token: tokenA, body: { amount_cents: 900 } }
    );
    assert.equal(belowAllocated.status, 409);
    assert.equal(belowAllocated.body.error, "AMOUNT_BELOW_ALLOCATED");

    const overAlloc = await request<{ error: string }>("POST", "/settlements", {
      token: tokenA,
      body: {
        friend_id: friendId,
        currency: "MYR",
        paid_amount_cents: 1600,
        allocations: [{ debt_item_id: itemId, allocated_cents: 1600 }],
      },
    });
    assert.equal(overAlloc.status, 409);
    assert.equal(overAlloc.body.error, "OVER_ALLOCATION");

    const raceBody = {
      friend_id: friendId,
      currency: "MYR",
      paid_amount_cents: 1500,
      allocations: [{ debt_item_id: itemId, allocated_cents: 1500 }],
    };
    const [race1, race2] = await Promise.all([
      request<{ error?: string }>("POST", "/settlements", {
        token: tokenA,
        body: raceBody,
      }),
      request<{ error?: string }>("POST", "/settlements", {
        token: tokenA,
        body: raceBody,
      }),
    ]);
    const raceStatuses = [race1.status, race2.status].sort((a, b) => a - b);
    assert.deepEqual(raceStatuses, [201, 409]);
    const loser = race1.status === 409 ? race1 : race2;
    assert.equal(loser.body.error, "OVER_ALLOCATION");

    const itemsAfterRace = await request<{
      items: Array<{ id: string; status: string; remaining_cents: number }>;
    }>("GET", `/items?friend_id=${friendId}`, { token: tokenA });
    assert.equal(itemsAfterRace.status, 200);
    const settledItem = itemsAfterRace.body.items.find((i) => i.id === itemId);
    assert.equal(settledItem?.status, "settled");
    assert.equal(settledItem?.remaining_cents, 0);

    // Delete the extra unsettled item and verify friend open balance is 0
    assert.equal(
      (await request("DELETE", `/items/${extraItemId}`, { token: tokenA }))
        .status,
      200
    );

    const friendAfter = await request<{ friend: { open_cents: number } }>(
      "GET",
      `/friends/${friendId}`,
      { token: tokenA }
    );
    assert.equal(friendAfter.status, 200);
    assert.equal(friendAfter.body.friend.open_cents, 0);

    const settlementsList = await request<{
      settlements: Array<{ receipt: { id: string } | null }>;
    }>("GET", `/settlements?friend_id=${friendId}`, { token: tokenA });
    assert.equal(settlementsList.status, 200);
    assert.ok(
      settlementsList.body.settlements.some((s) => s.receipt?.id === receiptId)
    );

    // 9. Delete friend & account
    assert.equal(
      (await request("DELETE", `/friends/${friendId}`, { token: tokenA }))
        .status,
      200
    );

    const badDeleteAccount = await request("DELETE", "/auth/account", {
      token: tokenA,
      body: { password: "WrongPassword!" },
    });
    assert.equal(badDeleteAccount.status, 401);

    const deleteAccount = await request<{ deleted: boolean }>(
      "DELETE",
      "/auth/account",
      {
        token: tokenA,
        body: { password: "UpdatedPassword456!" },
      }
    );
    assert.equal(deleteAccount.status, 200);
    assert.equal(deleteAccount.body.deleted, true);

    const meAfterDelete = await request("GET", "/auth/me", { token: tokenA });
    assert.equal(meAfterDelete.status, 401);
  });
});
