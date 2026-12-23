import { confirmedGuestSessionSchema, guestSessionSchema, matchReplySchema, matchViewSchema } from "@ollu/contracts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, requestJson } from "../src/lib/api.ts";

for (const [path, schema, body] of [
  ["/guest/session", guestSessionSchema, { status: "ready", ageConfirmed: "private" }],
  ["/guest/confirm-age", confirmedGuestSessionSchema, { status: "ready", ageConfirmed: false }],
] as const) {
  test(`${path} rejects an invalid declaration without disclosing the response`, async (context) => {
    context.mock.method(globalThis, "fetch", async () => Response.json(body));
    await assert.rejects(requestJson(path, schema, { method: "POST" }), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.message, "The API returned an invalid response.");
      return true;
    });
  });
}

test("invalid Match events and command replies provide no usable state or private fields", () => {
  const invalid = { status: "matched", version: 1, partner: { country: "US", city: "private" } };
  for (const result of [
    matchViewSchema.safeParse(invalid),
    matchReplySchema.safeParse({ ok: true, view: invalid }),
    matchReplySchema.safeParse({ ok: false, reason: "unavailable", debug: "private" }),
  ]) {
    assert.equal(result.success, false);
    assert.equal(result.data, undefined);
  }
});

test("rate-limit guidance only exposes validated retry seconds", async (context) => {
  const reply = { reason: "rate-limited", retryAfterSeconds: 42 };
  for (const body of [reply, { ...reply, private: "secret" }, { ...reply, retryAfterSeconds: -1 }]) {
    context.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 429 }));
    await assert.rejects(requestJson("/guest/session", guestSessionSchema), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.retryAfterSeconds, body === reply ? 42 : undefined);
      assert.doesNotMatch(error.message, /secret/);
      return true;
    });
  }
});

test("only validated Guest session denials carry Ban details", async (context) => {
  const ban = { reason: "banned", until: null };
  for (const body of [ban, { ...ban, until: 1e16 }, { ...ban, private: "secret" }, { message: "Forbidden" }]) {
    context.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 403 }));
    await assert.rejects(requestJson("/guest/session", guestSessionSchema), (error) => {
      assert.ok(error instanceof ApiError);
      assert.deepEqual(error.ban, body === ban ? ban : undefined);
      return true;
    });
  }
});
