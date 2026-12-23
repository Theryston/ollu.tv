import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inspect } from "./inspect.ts";

test("continuous synthetic audio rejects a split opening marker and a missing interval from either sender", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ollu-tones-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function check(first: string, second: string) {
    const file = join(dir, "signals.ogg");
    execFileSync("ffmpeg", [
      "-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='0.2*(${first}+${second})':d=4`, "-c:a", "libopus", file,
    ]);
    inspect(file, false);
  }
  const tone = (marker: number, body: number, start = 0.4) =>
    `sin(2*PI*t*if(lt(t,${start}),${marker},${body}))`;
  const first = tone(1200, 440);
  const second = tone(1600, 880);
  check(first, second);
  assert.throws(() => check(`${tone(1200, 440, 1.4)}*not(between(t,0.2,1.2))`, second), /audio gap/i);
  assert.throws(() => check(first, `${second}*not(between(t,1.6,2.6))`), /audio gap/i);
});
