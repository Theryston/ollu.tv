import assert from "node:assert/strict";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function holdPath(room: string) {
  assert.match(room, /^RM_[A-Za-z0-9_-]+$/);
  return join(tmpdir(), `ollu-test-hold-${room}`);
}

export async function holdReadiness(room: string) {
  const path = holdPath(room);
  await writeFile(path, "", { flag: "wx" });
  return () => rm(path, { force: true });
}
