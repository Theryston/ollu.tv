import { Injectable, Logger, type OnModuleDestroy } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  private readonly db: ReturnType<typeof drizzle>;

  constructor() {
    if (!process.env.DATABASE_URL) {
      throw new Error("Set DATABASE_URL before starting the API.");
    }

    this.pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 2_000,
      query_timeout: 2_000,
    });
    const logger = new Logger(DatabaseService.name);
    this.pool.on("error", () => logger.warn("An idle PostgreSQL connection was lost."));
    this.db = drizzle(this.pool);
  }

  async ping() {
    await this.db.execute(sql`select 1`);
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
