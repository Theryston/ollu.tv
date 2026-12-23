import { reportQueueSchema } from "@ollu/contracts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAdmin, queue, signIn } from "./admin-client.js";
import { player, workers } from "./match-client.js";

test("the protected queue distinguishes shared signals by role and ignores unavailable and expired observations", async (context) => {
  const [url, other] = await workers(context);
  const admin = createAdmin();
  const token = await signIn(other, admin);
  async function report(from: string | null, against: string | null) {
    const reporter = await player(context, url, "BR", "US");
    const reported = await player(context, other, "US", "BR");
    for (const [guest, fingerprint] of [[reporter, from], [reported, against]] as const) {
      const reply = await guest.command({ action: "start", group: guest.group, version: 0, fingerprint });
      assert.ok(reply.ok);
    }
    for (const guest of [reporter, reported]) {
      const { attemptId } = await guest.wait("connecting");
      await guest.command({ action: "acknowledge", attemptId });
    }
    const { conversationId, pairId } = await reporter.wait("matched");
    await reporter.command({ action: "leave", pairId });
    const response = await fetch(url + "/reports", {
      method: "POST", headers: { cookie: reporter.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, reason: "spam" }),
    });
    assert.equal(response.status, 200);
    assert.equal((await queue(url, reporter.cookie)).status, 401);
    return conversationId;
  }

  const a = "a".repeat(32);
  const b = "b".repeat(32);
  const cases = [
    await report(a, b),
    await report(a, "c".repeat(32)),
    await report("d".repeat(32), b),
    await report(b, a),
    await report(null, null),
    await report(null, null),
  ];
  async function flags(cookie: string) {
    const response = await queue(other, cookie);
    assert.equal(response.status, 200);
    const rows = reportQueueSchema.parse(await response.json());
    return cases.map((id) => {
      const row = rows.find((entry) => entry.conversationId === id);
      assert.ok(row);
      return [row.possibleRepeatAbuse, row.possibleReporterOverlap];
    });
  }
  assert.deepEqual(await flags(token), [
    [true, true], [false, true], [true, false], [false, false], [false, false], [false, false],
  ]);
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() + 31 * 86_400_000 });
  assert.equal((await queue(other, token)).status, 401);
  const freshToken = await signIn(other, admin);
  assert.deepEqual(await flags(freshToken), cases.map(() => [false, false]));
});
