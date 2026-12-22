import { CancelledError, environmentManager } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { test } from "node:test";
import { countryRoomSuggestion } from "../src/features/country-room/suggestion.ts";
import { ApiError } from "../src/lib/api.ts";
import { getQueryClient } from "../src/lib/query-client.ts";

test("server renders have isolated caches and browser renders share one client", (context) => {
  const first = getQueryClient();
  first.setQueryData(countryRoomSuggestion.queryKey, { countryRoom: "US" });
  assert.equal(getQueryClient().getQueryData(countryRoomSuggestion.queryKey), undefined);

  context.mock.method(environmentManager, "isServer", () => false);
  assert.equal(getQueryClient(), getQueryClient());
});

test("a Country Room suggestion uses the API once until invalidated", async (context) => {
  const request = context.mock.method(globalThis, "fetch", async () =>
    Response.json({ countryRoom: "US" }),
  );
  const client = getQueryClient();
  assert.equal(await client.query(countryRoomSuggestion), "US");
  assert.equal(await client.query(countryRoomSuggestion), "US");
  assert.equal(request.mock.callCount(), 1);
  const [call] = request.mock.calls;
  assert.ok(call);
  const [url, init] = call.arguments;
  assert.match(String(url), /\/country-room\/suggestion$/);
  assert.equal(init?.cache, "no-store");

  await client.invalidateQueries({ queryKey: countryRoomSuggestion.queryKey });
  await client.query(countryRoomSuggestion);
  assert.equal(request.mock.callCount(), 2);
});

for (const [scenario, body, status] of [
  ["unsupported room", '{"countryRoom":"XX","debug":"private"}', 200],
  ["malformed JSON", "private", 200],
  ["HTTP error", "private", 503],
] as const) {
  test(`a Country Room suggestion rejects a response with ${scenario} without leaking its body`, async (context) => {
    const request = context.mock.method(globalThis, "fetch", async () => new Response(body, { status }));
    const client = getQueryClient();
    await assert.rejects(client.query(countryRoomSuggestion), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, status);
      assert.doesNotMatch(error.message, /private/);
      return true;
    });
    assert.equal(request.mock.callCount(), 1);
    assert.equal(client.getQueryData(countryRoomSuggestion.queryKey), undefined);
  });
}

test("cancelling a Country Room suggestion aborts its HTTP request", async (context) => {
  const pendingRequest: typeof fetch = async (_url, options) =>
    new Promise<Response>((_, reject) => {
      const signal = options?.signal;
      assert.ok(signal);
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  const request = context.mock.method(globalThis, "fetch", pendingRequest);
  const client = getQueryClient();
  const pending = client.query(countryRoomSuggestion);
  await client.cancelQueries({ queryKey: countryRoomSuggestion.queryKey });
  await assert.rejects(pending, CancelledError);
  assert.equal(request.mock.calls[0]?.arguments[1]?.signal?.aborted, true);
});
