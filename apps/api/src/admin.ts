import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { adminLoginSchema } from "@ollu/contracts";
import { text } from "node:stream/consumers";
import { AdminModule } from "./modules/admin/admin.module.js";
import { AdminRepository } from "./modules/admin/admin.repository.js";
import { hashPassword } from "./modules/admin/passwords.js";

async function readPassword() {
  if (process.stdin.isTTY) throw new Error("Supply the password on standard input.");
  const password = adminLoginSchema.shape.password.parse((await text(process.stdin)).replace(/\r?\n$/, ""));
  return hashPassword(password);
}

async function run() {
  const [action, address] = process.argv.slice(2);
  if (process.argv.length !== 4 || (action !== "create" && action !== "reset-password" && action !== "deactivate")) {
    console.error("Usage: nub src/admin.ts create|reset-password|deactivate EMAIL");
    process.exitCode = 1;
    return;
  }
  const email = adminLoginSchema.shape.email.parse(address);
  const app = await NestFactory.createApplicationContext(AdminModule, { logger: false, abortOnError: false });
  try {
    const repository = app.get(AdminRepository);
    if (action === "create") {
      await repository.create(email, await readPassword());
      console.info("Administrator created.");
    } else if (action === "reset-password") {
      await repository.revokeSessions(email, { passwordHash: await readPassword() });
      console.info("Password reset. All sessions revoked.");
    } else {
      await repository.revokeSessions(email, "deactivate");
      console.info("Account deactivated. All sessions revoked.");
    }
  } finally {
    await app.close();
  }
}

run().catch((error) => {
  console.error("Administrator command failed", error);
  process.exitCode = 1;
});
