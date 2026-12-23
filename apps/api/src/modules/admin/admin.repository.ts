import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { and, eq, gt, sql } from "drizzle-orm";
import type { Database } from "../database/database.module.js";
import { visibleRecords } from "../database/record-visibility.js";
import { accounts, adminSessions } from "./admin.schema.js";

const administrator = and(visibleRecords(accounts), eq(accounts.isAdministrator, true));

@Injectable()
export class AdminRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async create(email: string, passwordHash: string) {
    await this.db.insert(accounts).values({ email, passwordHash, isAdministrator: true });
  }

  async revokeSessions(email: string, change: { passwordHash: string } | "deactivate") {
    const update = change === "deactivate" ? { deletedAt: sql`statement_timestamp()` } : change;
    await this.db.transaction(async (tx) => {
      const [account] = await tx.update(accounts).set(update)
        .where(and(administrator, eq(accounts.email, email))).returning({ id: accounts.id });
      if (!account) throw new Error("Active Administrator not found.");
      await tx.update(adminSessions).set({ deletedAt: sql`statement_timestamp()` })
        .where(and(visibleRecords(adminSessions), eq(adminSessions.accountId, account.id)));
    });
  }

  async credentials(email: string) {
    const [account] = await this.db.select({ id: accounts.id, passwordHash: accounts.passwordHash })
      .from(accounts).where(and(administrator, eq(accounts.email, email)));
    return account;
  }

  async signIn(account: { id: string; passwordHash: string }, tokenHash: string) {
    return this.db.transaction(async (tx) => {
      // Serialize issuance with password changes and deactivation after password verification.
      const [current] = await tx.select({ id: accounts.id }).from(accounts).where(and(
        administrator, eq(accounts.id, account.id), eq(accounts.passwordHash, account.passwordHash),
      )).for("update");
      if (!current) return false;
      await tx.insert(adminSessions).values({ accountId: current.id, tokenHash });
      return true;
    });
  }

  async authorize(tokenHash: string, nextHash?: string) {
    const [authorized] = await this.db.update(adminSessions).set({
      ...(nextHash ? { tokenHash: nextHash } : {}),
      updatedAt: sql`statement_timestamp()`,
    })
      .from(accounts).where(and(
        visibleRecords(adminSessions), eq(adminSessions.tokenHash, tokenHash),
        eq(accounts.id, adminSessions.accountId), administrator,
        gt(adminSessions.updatedAt, sql`statement_timestamp() - interval '30 minutes'`),
        gt(adminSessions.createdAt, sql`statement_timestamp() - interval '12 hours'`),
      )).returning({ accountId: adminSessions.accountId });
    return authorized?.accountId;
  }

  async signOut(tokenHash: string) {
    const [closed] = await this.db.update(adminSessions).set({ deletedAt: sql`statement_timestamp()` })
      .where(and(visibleRecords(adminSessions), eq(adminSessions.tokenHash, tokenHash))).returning();
    return closed;
  }
}
