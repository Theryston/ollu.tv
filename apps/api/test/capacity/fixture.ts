import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

// No external endpoints, Compose services, image pulls or shared storage.
function docker(...args: string[]) {
  return execFileSync("docker", ["--host", "unix:///var/run/docker.sock", ...args], {
    encoding: "utf8",
  }).trim();
}

function container(image: string, port: number, options: string[] = [], ...command: string[]) {
  const id = docker("run", "--pull=never", "--rm", "-d", "-p", `127.0.0.1::${port}`,
    ...options, image, ...command);
  console.log(image, id);
  process.once("exit", () => {
    try {
      docker("stop", "--time", "5", id);
    } catch {
      console.error(`Check cleanup for ${id}`);
      process.exitCode = 1;
    }
  });
  const endpoint = docker("port", id, `${port}/tcp`);
  assert.match(endpoint, /^127\.0\.0\.1:\d+$/);
  return { id, endpoint };
}

export async function startLab() {
  process.once("SIGINT", () => process.exit(130));
  process.once("SIGTERM", () => process.exit(143));
  const pg = container("postgres:17-alpine", 5432, ["-e", "POSTGRES_USER=ollu", "-e", "POSTGRES_PASSWORD=ollu"]);
  const redis = container("redis:8-alpine", 6379, [], "redis-server", "--save", "", "--appendonly", "no");
  for (let attempt = 1; ; attempt++) {
    try {
      docker("exec", pg.id, "pg_isready", "-h", "127.0.0.1", "-U", "ollu");
      break;
    } catch (error) {
      if (attempt >= 30) throw error;
      await delay(1_000);
    }
  }
  const database = `postgresql://ollu:ollu@${pg.endpoint}/ollu`;
  const db = drizzle(database);
  try {
    await migrate(db, { migrationsFolder: "./drizzle" });
  } finally {
    await db.$client.end();
  }
  console.log(process.version, docker("exec", pg.id, "postgres", "-V"), docker("exec", redis.id, "redis-server", "-v"));

  const namespace = randomUUID();
  async function startApi() {
    const worker = fork(new URL("../presence-worker.ts", import.meta.url), {
      env: {
        ...process.env, DATABASE_URL: database, REDIS_URL: `redis://${redis.endpoint}`,
        GUEST_LIMIT: "100000", SEARCH_LIMIT: "100000",
        PRESENCE_NAMESPACE: namespace, API_HOST: "127.0.0.1", WEB_ORIGIN: "http://127.0.0.1:3000",
        NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true", LOCAL_TEST_ENCOUNTER_AGE_MS: "0", IPINFO_TOKEN: "",
        TRUSTED_PROXIES: "", CLOUDFLARE_TRUSTED_PROXIES: "",
      },
    });
    process.once("exit", () => worker.kill());
    const [url] = await once(worker, "message", { signal: AbortSignal.timeout(15_000) });
    assert.ok(typeof url === "string" && /^http:\/\/127\.0\.0\.1:\d+$/.test(url));
    return { worker, url };
  }
  return Promise.all([startApi(), startApi()] as const);
}

export function memoryAvailable() {
  const value = readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/);
  return Math.round(Number(value?.[1]) / 1_024);
}

function cpuTime() {
  const times = cpus().map(({ times }) => times);
  return {
    idle: times.reduce((sum, t) => sum + t.idle, 0),
    total: times.reduce((sum, t) => sum + t.idle + t.irq + t.nice + t.sys + t.user, 0),
  };
}

export function measureResources(nodes: Awaited<ReturnType<typeof startLab>>) {
  const start = cpuTime();
  return () => {
    const cpu = cpuTime();
    const peakRssMiB = [process.pid, ...nodes.map(({ worker }) => worker.killed ? undefined : worker.pid)]
      .map((pid) => {
        if (!pid) return null;
        const peak = readFileSync(`/proc/${pid}/status`, "utf8").match(/VmHWM:\s+(\d+)/);
        return Math.round(Number(peak?.[1]) / 1_024);
      });
    return {
      availableMiB: memoryAvailable(), peakRssMiB,
      hostCpuPercent: Math.round(100 * (1 - (cpu.idle - start.idle) / (cpu.total - start.total))),
    };
  };
}
