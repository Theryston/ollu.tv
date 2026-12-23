import { expect, test as base } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

function provisionAdmin() {
  const email = randomUUID() + "@example.org";
  const password = randomUUID();
  adminCommand("create", email, password);
  let active = true;
  return {
    email, password,
    resetPassword: (replacement: string) => adminCommand("reset-password", email, replacement),
    deactivate() {
      if (!active) return;
      adminCommand("deactivate", email);
      active = false;
    },
  };
}

export const test = base.extend<{ admin: ReturnType<typeof provisionAdmin> }>({
  admin: async ({}, runTest) => {
    const admin = provisionAdmin();
    try {
      await runTest(admin);
    } finally {
      admin.deactivate();
    }
  },
});

function adminCommand(action: "create" | "reset-password" | "deactivate", email: string, password = "") {
  const provision = spawnSync("nub", ["src/admin.ts", action, email], {
    cwd: "../api", input: password + "\n", encoding: "utf8",
    env: { ...process.env, DATABASE_URL: process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu" },
  });
  expect(provision.status, provision.stderr).toBe(0);
}
