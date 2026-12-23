import { MutationObserver } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { randomUUIDv7 } from "node:crypto";
import { test } from "node:test";
import { clearReportConversations, conversations, submitReport } from "../src/features/reports/queries.ts";
import { ApiError } from "../src/lib/api.ts";
import { getQueryClient } from "../src/lib/query-client.ts";

test("a malformed recent Conversation can be retried, then cleared when the Guest changes", async (context) => {
  const client = getQueryClient();
  const row = { conversationId: randomUUIDv7(), partner: null, mode: "text", startedAt: 10, endedAt: 20 };
  const request = context.mock.method(globalThis, "fetch", async () => Response.json([{ ...row, guest: "private" }]));
  await assert.rejects(client.query(conversations), ApiError);
  assert.equal(client.getQueryData(conversations.queryKey), undefined);
  request.mock.mockImplementation(async () => Response.json([row]));
  assert.deepEqual(await client.query(conversations), [row]);
  clearReportConversations(client);
  assert.equal(client.getQueryData(conversations.queryKey), undefined);
});

test("only a valid receipt invalidates the Guest's Conversation picker", async (context) => {
  const client = getQueryClient();
  client.setQueryData(conversations.queryKey, []);
  const request = context.mock.method(globalThis, "fetch", async () => Response.json({ status: "pending" }));
  const mutation = new MutationObserver(client, submitReport(client));
  const input = { conversationId: randomUUIDv7(), reason: "other" } as const;
  await assert.rejects(mutation.mutate(input), ApiError);
  assert.equal(client.getQueryState(conversations.queryKey)?.isInvalidated, false);
  request.mock.mockImplementation(async () => Response.json({ status: "saved" }));
  await mutation.mutate(input);
  assert.equal(client.getQueryState(conversations.queryKey)?.isInvalidated, true);
});
