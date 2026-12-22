import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { compileTrustedProxies } from "./trusted-proxies.js";

export async function createApplication() {
  const trustedProxies = compileTrustedProxies("TRUSTED_PROXIES");
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set("trust proxy", trustedProxies);
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? "http://127.0.0.1:3000" });
  return app;
}
