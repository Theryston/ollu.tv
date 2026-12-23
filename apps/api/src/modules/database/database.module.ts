import { appeals } from "../appeals/appeals.schema.js";
import { banEvents, reviews } from "../reviews/reviews.schema.js";
import { accounts, adminSessions } from "../admin/admin.schema.js";
import { Module } from "@nestjs/common";
import { DrizzleModule } from "@nestjs/drizzle";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { AppConfig, ConfigModule } from "../../config/config.module.js";
import { callRecordings, videoRecordings } from "../calls/calls.schema.js";
import { messages, pendingAttachments } from "../chat/chat.schema.js";
import { conversations } from "../conversations/conversations.schema.js";
import { reports } from "../reports/reports.schema.js";
import { users } from "../users/users.schema.js";

const schema = { appeals, banEvents, reviews, reports, accounts, adminSessions, users, conversations, messages, pendingAttachments, callRecordings, videoRecordings };

export type Database = NodePgDatabase<typeof schema>;

@Module({
  imports: [
    DrizzleModule.forRootAsync<typeof drizzle>({
      imports: [ConfigModule],
      inject: [AppConfig],
      useFactory: (config: AppConfig) => ({
        drizzle,
        connection: {
          connectionString: config.databaseUrl,
          connectionTimeoutMillis: 2_000,
          query_timeout: 2_000,
        },
        schema,
      }),
    }),
  ],
})
export class DatabaseModule {}
