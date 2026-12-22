import { Injectable } from "@nestjs/common";
import { InjectDrizzle } from "@nestjs/drizzle";
import { sql } from "drizzle-orm";
import type { Database } from "../../database/database.module.js";

@Injectable()
export class CheckReadinessService {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  async execute(): Promise<boolean> {
    try {
      await this.database.execute(sql`select 1`);
      return true;
    } catch {
      return false;
    }
  }
}
