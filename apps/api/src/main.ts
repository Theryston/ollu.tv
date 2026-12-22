import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createApplication } from "./application.js";
import { AppConfig } from "./config/config.module.js";

if (existsSync(".env")) loadEnvFile(".env");

const app = await createApplication();
const config = app.get(AppConfig);
app.enableShutdownHooks();
await app.listen(config.apiPort, config.apiHost);
