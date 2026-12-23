import assert from "node:assert/strict";
import { test } from "node:test";
import { adminSession, clearAdminQueue, queue } from "../src/features/admin/queries.ts";
import { getQueryClient } from "../src/lib/query-client.ts";
import { ApiError } from "../src/lib/api.ts";

test("session denial and a failed session lookup have distinct recovery paths", async (context) => {
  const request = context.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 401 }));
  assert.equal(await adminSession("synthetic"), "denied");
  request.mock.mockImplementation(async () => Response.json({}, { status: 503 }));
  assert.equal(await adminSession("synthetic"), "unavailable");
  request.mock.mockImplementation(async () => Response.json({ authenticated: "true" }));
  assert.equal(await adminSession("synthetic"), "unavailable");
  request.mock.mockImplementation(async () => Response.json({ authenticated: true }));
  assert.equal(await adminSession("synthetic"), "authenticated");
});

test("the queue rejects malformed Reports and drops cached results when the Administrator changes", async (context) => {
  const client = getQueryClient();
  const request = context.mock.method(globalThis, "fetch", async () => Response.json([{ comment: "private" }]));
  await assert.rejects(client.query(queue), ApiError);
  assert.equal(client.getQueryData(queue.queryKey), undefined);
  request.mock.mockImplementation(async () => Response.json([]));
  assert.deepEqual(await client.query(queue), []);
  clearAdminQueue(client);
  assert.equal(client.getQueryData(queue.queryKey), undefined);
});

test("a dashboard without an access cookie waits for browser renewal and retries a denied queue once", async (context) => {
  assert.equal(await adminSession(undefined, true), "refresh");
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls.push((options.method ?? "GET") + " " + new URL(url).pathname);
    if (calls.length <= 2) return Response.json({}, { status: 401 });
    if (calls.length === 3) return Response.json({ authenticated: true });
    return Response.json([]);
  });
  assert.deepEqual(await getQueryClient().query(queue), []);
  assert.deepEqual(calls, ["GET /admin/reports", "GET /admin/session", "POST /admin/refresh", "GET /admin/reports"]);
});

test("a second tab reuses another tab's renewal after acquiring the browser lock", async (context) => {
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(new URL(url).pathname);
    if (calls.length === 1) return Response.json({}, { status: 401 });
    if (calls.length === 2) return Response.json({ authenticated: true });
    return Response.json([]);
  });
  assert.deepEqual(await getQueryClient().query(queue), []);
  assert.deepEqual(calls, ["/admin/reports", "/admin/session", "/admin/reports"]);
});
