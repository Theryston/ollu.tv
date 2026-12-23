import { createHash } from "node:crypto";
import { Client } from "pg";

// Only operate on a freshly issued, confirmed test identity on the local Playwright API.
export async function revokeBrowserGuest(token: string, bannedUntil?: Date | "infinity" | null) {
  const database = new URL(process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu");
  if (process.env.PLAYWRIGHT_BASE_URL || !["127.0.0.1", "localhost"].includes(database.hostname) ||
    database.pathname !== "/ollu" || database.search || !/^[\w-]{43}$/.test(token)) {
    throw new Error("Expected a local Playwright database and test Guest.");
  }
  const client = new Client({ connectionString: database.href });
  await client.connect();
  try {
    const result = await client.query(`
      UPDATE users SET ${bannedUntil === undefined ? "deleted_at = statement_timestamp()" : "banned_until = $2"},
        updated_at = statement_timestamp()
      WHERE guest_token_hash = $1 AND is_guest AND age_confirmed_at IS NOT NULL AND deleted_at IS NULL
        AND created_at > statement_timestamp() - interval '2 minutes'
    `, [createHash("sha256").update(token).digest("hex"), ...(bannedUntil === undefined ? [] : [bannedUntil])]);
    if (result.rowCount !== 1) throw new Error("Expected one newly confirmed test Guest.");
  } finally {
    await client.end();
  }
}
