import { createApplication } from "../src/application.js";

// Give the test a real process it can stop without running shutdown hooks.
process.once("disconnect", () => process.exit());
const app = await createApplication({ logger: false });
await app.listen(0, "127.0.0.1");
process.send!(await app.getUrl());
