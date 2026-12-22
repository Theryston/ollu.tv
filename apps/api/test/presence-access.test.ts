import { getDrizzleToken } from "@nestjs/drizzle";
import { eq, sql } from "drizzle-orm";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Database } from "../src/modules/database/database.module.js";
import { tokenHash } from "../src/modules/guests/services/resolve-guest.service.js";
import { users } from "../src/modules/users/users.schema.js";
import { UsersRepository } from "../src/modules/users/users.repository.js";
import { activity, connect, guest, nextActivity, nextEvent, startApiInstance } from "./presence-client.js";

for (const restriction of ["Ban on selection", "archive during idle browsing"]) {
  test(`${restriction} ends live presence without disconnect grace`, async (context) => {
    const app = await startApiInstance(context);
    const url = await app.getUrl();
    const repository = app.get(UsersRepository);
    const cookie = await guest(url);
    const subject = await repository.accessibleGuest(tokenHash(cookie.split("=")[1]!));
    assert.ok(subject);
    try {
      const observer = await connect(context, url, await guest(url));
      const client = await connect(context, url, cookie);
      const group = { countryRoom: "US", mode: "video" };
      observer.emit("presence:resume", group);
      const alone = await nextActivity(observer);
      client.emit("presence:resume", group);
      const [arrival] = await Promise.all([nextActivity(observer), nextActivity(client)]);
      assert.equal(arrival.online, 2);

      const deniedViews: unknown[] = [];
      client.on("presence:view", (view: unknown) => deniedViews.push(view));
      const events = Promise.all([
        nextEvent(client, "presence:error", 8_000), nextEvent(client, "disconnect", 8_000),
        nextEvent(observer, "presence:view", 8_000),
      ]);
      if (restriction === "Ban on selection") {
        await app.get<Database>(getDrizzleToken()).update(users)
          .set({ bannedUntil: sql`'infinity'` }).where(eq(users.id, subject.id));
        client.emit("presence:select", { countryRoom: "BR", mode: "text" });
      } else {
        await repository.delete(subject.id);
      }
      const [error, reason, remaining] = await events;
      assert.deepEqual(error, { reason: "forbidden" });
      assert.deepEqual(deniedViews, []);
      assert.equal(reason, "io server disconnect");
      assert.deepEqual(activity(remaining), alone);
    } finally {
      await repository.hardDelete(subject.id);
    }
  });
}
