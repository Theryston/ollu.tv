import { createApplication } from "./application.js";
import { AppConfig } from "./config/config.module.js";

const app = await createApplication();
const config = app.get(AppConfig);
app.enableShutdownHooks();
await app.listen(config.apiPort, config.apiHost);
