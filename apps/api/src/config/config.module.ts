import { randomBytes } from "node:crypto";
import { Global, Module } from "@nestjs/common";
import ipAddress from "ipaddr.js";
import { z } from "zod";
import { compileTrustedProxies } from "../shared/http/trusted-proxies.js";

const processSigningKey = randomBytes(32);
const mediaEndpoint = z.url({ protocol: /^https?$/, hostname: /.+/ });
const positive = z.coerce.number().int().positive().max(2_147_483_647);
const environment = z.object({
  ADMIN_JWT_SECRET: z.string().trim().min(32).optional(),
  SEARCH_LIMIT: positive.default(60),
  SEARCH_WINDOW_SECONDS: positive.default(60),
  SIGN_IN_LIMIT: positive.default(10),
  SIGN_IN_WINDOW_SECONDS: positive.default(900),
  GUEST_LIMIT: positive.default(20),
  GUEST_WINDOW_SECONDS: positive.default(600),
  API_HOST: z.union([
    z.ipv4(),
    z.ipv6(),
    z.hostname().refine((host) => !/^[\d.]+$/.test(host)),
  ]).default("127.0.0.1"),
  API_PORT: z.string().regex(/^\d+$/).transform(Number)
    .pipe(z.int().min(1).max(65_535)).default(3001),
  WEB_ORIGIN: z.url({ protocol: /^https?$/, hostname: /^[^*]+$/ })
    .refine((value) => /^https?:\/\/[^/?#@\\]+\/?$/i.test(value))
    .transform((value) => new URL(value).origin)
    .default("http://127.0.0.1:3000"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/, hostname: /.+/ }).default("redis://127.0.0.1:63799"),
  PRESENCE_NAMESPACE: z.string().regex(/^[a-zA-Z0-9_-]+$/).default("ollu"),
  NODE_ENV: z.string().optional(),
  LOCAL_LAN_IP: z.ipv4().pipe(z.string().refine((ip) => ipAddress.process(ip).range() === "private")).optional(),
  LOCAL_TEST_ORIGINS: z.enum(["true", "false"]).default("false"),
  LOCAL_TEST_ENCOUNTER_AGE_MS: z.coerce.number().int().min(0).max(86_400_000).default(0),
  LOCAL_GEOJS: z.enum(["true", "false"]).default("false"),
  TRUSTED_PROXIES: z.string().optional(),
  CLOUDFLARE_TRUSTED_PROXIES: z.string().optional(),
  S3_ENDPOINT: mediaEndpoint.default("http://127.0.0.1:19000"),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_BUCKET: z.string().min(1).default("ollu-local"),
  S3_ACCESS_KEY_ID: z.string().min(1).default("ollulocal"),
  S3_SECRET_ACCESS_KEY: z.string().min(1).default("synthetic-ollu-storage-only"),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("true"),
  S3_EGRESS_ENDPOINT: mediaEndpoint.default("http://storage:9000"),
  LIVEKIT_URL: z.url({ protocol: /^wss?$/, hostname: /.+/ }).default("ws://127.0.0.1:17880"),
  LIVEKIT_API_KEY: z.string().min(1).default("ollulocal"),
  LIVEKIT_API_SECRET: z.string().min(1).default("synthetic-ollu-livekit-only-development"),
  LIVEKIT_RECORDER_URL: mediaEndpoint.default("http://127.0.0.1:17883"),
  IPINFO_TOKEN: z.string().trim().optional(),
});

function webOrigins(settings: z.infer<typeof environment>) {
  const { WEB_ORIGIN, API_HOST, NODE_ENV } = settings;
  const origins = [WEB_ORIGIN];
  const local = NODE_ENV === undefined || NODE_ENV === "development" || NODE_ENV === "test";
  if (!local || !["127.0.0.1", "localhost", "::1"].includes(API_HOST)) return origins;

  const alias = new URL(WEB_ORIGIN);
  if (alias.hostname === "127.0.0.1") alias.hostname = "localhost";
  else if (alias.hostname === "localhost") alias.hostname = "127.0.0.1";
  else return origins;
  origins.push(alias.origin);
  if (NODE_ENV === "development" && settings.LOCAL_LAN_IP &&
    !settings.TRUSTED_PROXIES?.trim() && !settings.CLOUDFLARE_TRUSTED_PROXIES?.trim()) {
    alias.hostname = settings.LOCAL_LAN_IP;
    origins.push(alias.origin);
  }
  return origins;
}

export class AppConfig {
  readonly limits;
  readonly adminSigningKey;
  readonly apiHost;
  readonly apiPort;
  readonly webOrigin;
  readonly webOrigins;
  readonly databaseUrl;
  readonly redisUrl;
  readonly presenceNamespace;
  readonly localTestOrigins;
  readonly localTestEncounterAgeMs;
  readonly localGeoJS;
  readonly localSimulation;
  readonly trustProxy;
  readonly trustCloudflare;
  readonly ipinfoToken;
  readonly storage;
  readonly livekit;

  constructor(env: NodeJS.ProcessEnv) {
    const result = environment.safeParse(env);
    if (!result.success) {
      const names = new Set(result.error.issues.map((issue) => issue.path[0]));
      throw new Error(`Missing or invalid environment variables: ${[...names].join(", ")}`);
    }

    const settings = result.data;
    this.adminSigningKey = settings.ADMIN_JWT_SECRET ? Buffer.from(settings.ADMIN_JWT_SECRET) : processSigningKey;
    this.limits = {
      search: { count: settings.SEARCH_LIMIT, seconds: settings.SEARCH_WINDOW_SECONDS },
      signIn: { count: settings.SIGN_IN_LIMIT, seconds: settings.SIGN_IN_WINDOW_SECONDS },
      guest: { count: settings.GUEST_LIMIT, seconds: settings.GUEST_WINDOW_SECONDS },
    };
    this.apiHost = settings.API_HOST;
    this.apiPort = settings.API_PORT;
    this.webOrigin = settings.WEB_ORIGIN;
    this.webOrigins = webOrigins(settings);
    this.databaseUrl = settings.DATABASE_URL;
    this.redisUrl = settings.REDIS_URL;
    this.presenceNamespace = settings.PRESENCE_NAMESPACE;
    const loopback = settings.API_HOST === "127.0.0.1" || settings.API_HOST === "::1";
    const localWeb = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(this.webOrigin).hostname);
    const directDev = settings.NODE_ENV === "development" &&
      !settings.TRUSTED_PROXIES?.trim() && !settings.CLOUDFLARE_TRUSTED_PROXIES?.trim();
    this.localGeoJS = loopback && localWeb && directDev && settings.LOCAL_GEOJS === "true";
    this.localTestOrigins = loopback && !this.localGeoJS && settings.LOCAL_TEST_ORIGINS === "true"
      && (settings.NODE_ENV === "test" || settings.NODE_ENV === "development");
    this.localTestEncounterAgeMs = settings.NODE_ENV === "test" && this.localTestOrigins
      ? settings.LOCAL_TEST_ENCOUNTER_AGE_MS : 0;
    this.localSimulation = loopback && localWeb && (directDev || (settings.NODE_ENV === "test" && this.localTestOrigins));
    this.trustProxy = compileTrustedProxies("TRUSTED_PROXIES", settings.TRUSTED_PROXIES);
    this.trustCloudflare = compileTrustedProxies(
      "CLOUDFLARE_TRUSTED_PROXIES",
      settings.CLOUDFLARE_TRUSTED_PROXIES,
    );
    this.storage = {
      endpoint: settings.S3_ENDPOINT,
      region: settings.S3_REGION,
      bucket: settings.S3_BUCKET,
      forcePathStyle: settings.S3_FORCE_PATH_STYLE === "true",
      credentials: { accessKeyId: settings.S3_ACCESS_KEY_ID, secretAccessKey: settings.S3_SECRET_ACCESS_KEY },
    };
    this.livekit = {
      url: settings.LIVEKIT_URL,
      key: settings.LIVEKIT_API_KEY,
      secret: settings.LIVEKIT_API_SECRET,
      recorderUrl: settings.LIVEKIT_RECORDER_URL,
      egressEndpoint: settings.S3_EGRESS_ENDPOINT,
    };
    this.ipinfoToken = settings.IPINFO_TOKEN || undefined;
  }
}

@Global()
@Module({
  providers: [{ provide: AppConfig, useFactory: () => new AppConfig(process.env) }],
  exports: [AppConfig],
})
export class ConfigModule {}
