import "reflect-metadata";
import type { NestApplicationOptions } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { AppConfig } from "./config/config.module.js";

export async function createApplication(options: NestApplicationOptions = {}) {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: false,
    ...options,
  });
  const config = app.get(AppConfig);
  app.set("trust proxy", config.trustProxy);
  app.enableCors({ origin: config.webOrigins, credentials: true });
  return app;
}
