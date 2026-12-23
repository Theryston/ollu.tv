import { randomBytes, randomUUIDv7 } from "node:crypto";
import { Client } from "pg";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const id = randomUUIDv7();
  await client.query("insert into users (id, is_guest, guest_token_hash) values ($1, true, $2)",
    [id, tokenHash(randomBytes(32).toString("base64url"))]);
  console.log(id);
} finally {
  await client.end();
}
