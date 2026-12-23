import assert from "node:assert/strict";
import { test } from "node:test";
import { visitors, history } from "../src/features/admin/directory-queries.ts";
import { returnDestination } from "../src/features/admin/routes.ts";
import { clearAdminQueue } from "../src/features/admin/queries.ts";
import { getQueryClient } from "../src/lib/query-client.ts";
import { ApiError } from "../src/lib/api.ts";

test("visitor results stay scoped to filters, reject malformed data and clear on sign-out", async (context) => {
  const client = getQueryClient();
  const list = visitors({ page: 1, status: "active", search: "019a" });
  const reply = { page: 1, pageSize: 20, visitors: [], total: 0, stats: { visitors: 1, banned: 1, conversations: 0, reports: 0 } };
  const request = context.mock.method(globalThis, "fetch", async () => Response.json(reply));
  assert.deepEqual(await client.query(list), reply);
  assert.equal(client.getQueryData(visitors({ page: 1, status: "all", search: "019a" }).queryKey), undefined);
  request.mock.mockImplementation(async () => Response.json({ messages: [{ text: "private" }] }));
  await assert.rejects(client.query(history("01912345-6789-7000-8000-000000000001")), ApiError);
  clearAdminQueue(client);
  assert.equal(client.getQueryData(list.queryKey), undefined);
});

test("signing in returns only to recognized local administrative destinations", () => {
  const id = "01912345-6789-7000-8000-000000000001";
  for (const path of ["/admin/appeals", "/admin/visitors?city=Salvador&media=once&minutes=4", "/admin/reports?page=2", "/admin/visitors?search=019a&status=banned", "/admin/visitors/" + id + "?page=4", "/admin/visitors/" + id + "/bans", "/admin/conversations/" + id]) {
    assert.equal(returnDestination(path), path);
  }
  for (const path of ["https://example.org", "//example.org", "/admin/login", "/admin/visitors/not-a-guest", "/admin/reports/" + id + "/bans"]) {
    assert.equal(returnDestination(path), "/admin/visitors");
  }
});

test("cancelling a discarded history mount never dispatches an audited request", async (context) => {
  const client = getQueryClient();
  const request = context.mock.method(globalThis, "fetch", async () => Response.json({}));
  const options = history("01912345-6789-7000-8000-000000000001");
  const result = assert.rejects(client.query(options));
  await client.cancelQueries({ queryKey: options.queryKey });
  await result;
  assert.equal(request.mock.callCount(), 0);
});
