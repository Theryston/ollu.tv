import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}

export async function matchesPassword(password: string, hash?: string) {
  // Do the same expensive work for an unknown or inaccessible Account.
  const [salt, expected] = hash?.split(":") ?? [];
  const key = await derive(password, salt ?? randomBytes(16).toString("hex"));
  const stored = Buffer.from(expected ?? "", "hex");
  return stored.length === key.length && timingSafeEqual(stored, key);
}
