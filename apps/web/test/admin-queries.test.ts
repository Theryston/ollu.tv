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
