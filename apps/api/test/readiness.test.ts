import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createApplication } from "../src/application.js";

async function getReadiness() {
  const app = await createApplication({ logger: false });
  try {
    await app.listen(0, "127.0.0.1");
    return await fetch(new URL("/health/ready", await app.getUrl()));
  } finally {
    await app.close();
  }
}

test("the API is ready when its PostgreSQL connection can execute a query", async () => {
  const response = await getReadiness();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { status: "ready" });
});

test("the API is unavailable when PostgreSQL rejects the configured connection", async (context) => {
  const originalUrl = process.env.DATABASE_URL;
  assert.ok(originalUrl, "Set DATABASE_URL to the Compose PostgreSQL instance.");
  const unavailableUrl = new URL(originalUrl);
  unavailableUrl.pathname = `/missing_${randomUUID()}`;
  process.env.DATABASE_URL = unavailableUrl.toString();
  context.after(() => {
    process.env.DATABASE_URL = originalUrl;
  });

  const response = await getReadiness();
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "unavailable" });
});
