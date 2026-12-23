import { randomUUIDv7 } from "node:crypto";
import { Client } from "pg";

const database = new URL(process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu");
if (process.env.PLAYWRIGHT_BASE_URL || !["127.0.0.1", "localhost"].includes(database.hostname) ||
  database.pathname !== "/ollu" || database.search) throw new Error("Expected the local browser test database.");

const client = new Client({ connectionString: database.href });
await client.connect();
try {
  await client.query("begin");
  const subject = randomUUIDv7();
  const ids: string[] = [];
  await client.query("insert into users (id, is_guest) values ($1, true)", [subject]);
  for (let index = 0; index < 3; index++) {
    const reporter = randomUUIDv7();
    const conversation = randomUUIDv7();
    const report = randomUUIDv7();
    await client.query("insert into users (id, is_guest) values ($1, true)", [reporter]);
    await client.query(`insert into conversations
      (id, first_guest_id, second_guest_id, mode, started_at, ended_at, end_reason)
      values ($1, $2, $3, 'text', now(), now(), 'leave')`, [conversation, reporter, subject]);
    await client.query(`insert into reports (id, reporter_id, reported_id, conversation_id, reason, eligibility)
      values ($1, $2, $3, $4, 'spam', 'review')`, [report, reporter, subject, conversation]);
    ids.push(report);
  }
  await client.query("commit");
  console.log(ids.join(" "));
} finally {
  await client.end();
}
