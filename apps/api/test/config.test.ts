import assert from "node:assert/strict";
import { test } from "node:test";
import { AppConfig } from "../src/config/config.module.js";

const defaults = { DATABASE_URL: "postgresql://localhost/ollu" };

test("local defaults trust no forwarding headers and disable IPinfo", () => {
  const config = new AppConfig(defaults);
  assert.equal(config.apiHost, "127.0.0.1");
  assert.equal(config.apiPort, 3001);
  assert.equal(config.webOrigin, "http://127.0.0.1:3000");
  assert.equal(config.trustProxy("127.0.0.1", 0), false);
  assert.equal(config.trustCloudflare("127.0.0.1", 0), false);
  assert.equal(config.ipinfoToken, undefined);
});

test("only local development accepts both loopback web names on the configured scheme and port", () => {
  const remote = "https://app.example.com";
  const local = "https://localhost:3410";
  const ip = "https://127.0.0.1:3410";
  for (const NODE_ENV of [undefined, "development", "test"]) {
    const config = new AppConfig({ ...defaults, NODE_ENV, WEB_ORIGIN: local });
    assert.deepEqual(config.webOrigins, [local, ip]);
  }
  for (const env of [{ NODE_ENV: "production" }, { NODE_ENV: "staging" }, { API_HOST: "0.0.0.0" }]) {
    assert.deepEqual(new AppConfig({ ...defaults, WEB_ORIGIN: ip, ...env }).webOrigins, [ip]);
  }
  assert.deepEqual(new AppConfig({ ...defaults, WEB_ORIGIN: remote }).webOrigins, [remote]);
});

test("LAN development adds exactly one private web host on the configured port", () => {
  const env = { ...defaults, NODE_ENV: "development", LOCAL_LAN_IP: "192.168.1.15", WEB_ORIGIN: "http://localhost:3410" };
  const lan = "http://192.168.1.15:3410";
  assert.deepEqual(new AppConfig(env).webOrigins, [env.WEB_ORIGIN, "http://127.0.0.1:3410", lan]);
  for (const override of [
    { NODE_ENV: "production" }, { NODE_ENV: "test" }, { API_HOST: "0.0.0.0" },
    { WEB_ORIGIN: "https://example.org" }, { TRUSTED_PROXIES: "127.0.0.1" },
    { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1" },
  ]) {
    assert.ok(!new AppConfig({ ...env, ...override }).webOrigins.includes(lan));
  }
});

test("each application receives its own validated settings", () => {
  const config = new AppConfig({
    DATABASE_URL: "postgres://database/ollu",
    API_HOST: "::",
    API_PORT: "8080",
    WEB_ORIGIN: "https://example.com:443/",
    TRUSTED_PROXIES: "10.1.0.0/16, 192.0.2.1",
    CLOUDFLARE_TRUSTED_PROXIES: "2001:db8::/32",
    IPINFO_TOKEN: " test-token ",
  });
  assert.equal(config.apiHost, "::");
  assert.equal(config.apiPort, 8080);
  assert.equal(config.databaseUrl, "postgres://database/ollu");
  assert.equal(config.webOrigin, "https://example.com");
  assert.equal(config.trustProxy("10.1.0.1", 0), true);
  assert.equal(config.trustCloudflare("10.1.0.1", 0), false);
  assert.equal(config.trustCloudflare("2001:db8::1", 0), true);
  assert.equal(config.ipinfoToken, "test-token");
  assert.equal(new AppConfig(defaults).trustProxy("10.1.0.1", 0), false);
});

test("configuration errors identify variables without disclosing their values", () => {
  assert.throws(() => new AppConfig({}), /DATABASE_URL/);
  assert.throws(
    () => new AppConfig({
      DATABASE_URL: "https://admin:secret@example.com/ollu",
      WEB_ORIGIN: "https://example.com/private",
      IPINFO_TOKEN: "secret-token",
    }),
    { message: "Missing or invalid environment variables: WEB_ORIGIN, DATABASE_URL" },
  );
});

for (const [name, values] of Object.entries({
  API_HOST: ["", "127.0.0.1:3001", "999.0.0.1"],
  LOCAL_LAN_IP: ["*", "0.0.0.0", "127.0.0.1", "8.8.8.8", "192.168.1.1:3000"],
  API_PORT: ["0", "65536", "1.5", "3e3"],
  WEB_ORIGIN: [
    "*", "https://*.example.com", "ftp://example.com", "http://user@localhost",
    "https://example.com/path", "https://example.com?q=1", "https://example.com#fragment",
  ],
  DATABASE_URL: ["", "postgresql:///db", "postgresql://host:99999/db", "mysql://host/db"],
  TRUSTED_PROXIES: ["loopback", "192.0.2.1/33", "10.0.0.1,"],
  CLOUDFLARE_TRUSTED_PROXIES: ["::1/129", "fe80::1%eth0", "not-an-address"],
})) {
  test(`startup rejects invalid ${name} values`, () => {
    for (const value of values) {
      assert.throws(() => new AppConfig({ ...defaults, [name]: value }), new RegExp(name));
    }
  });
}

test("recorders and the API use separate endpoints for the same private bucket", () => {
  const config = new AppConfig({
    ...defaults,
    S3_ENDPOINT: "https://objects.example.com",
    S3_BUCKET: "history",
    S3_FORCE_PATH_STYLE: "false",
    S3_EGRESS_ENDPOINT: "http://storage:9000",
    LIVEKIT_URL: "wss://calls.example.com",
  });
  assert.equal(config.storage.endpoint, "https://objects.example.com");
  assert.equal(config.storage.bucket, "history");
  assert.equal(config.storage.forcePathStyle, false);
  assert.equal(config.livekit.egressEndpoint, "http://storage:9000");
  assert.equal(config.livekit.url, "wss://calls.example.com");
  assert.throws(() => new AppConfig({ ...defaults, LIVEKIT_URL: "https://invalid" }), /LIVEKIT_URL/);
  assert.throws(() => new AppConfig({ ...defaults, S3_FORCE_PATH_STYLE: "no" }), /S3_FORCE_PATH_STYLE/);
});

test("the documented S3 setup directs both API and recorder to the regional endpoint", () => {
  const endpoint = "https://s3.us-east-1.amazonaws.com";
  const config = new AppConfig({
    ...defaults,
    S3_BUCKET: "synthetic-history",
    S3_ENDPOINT: endpoint,
    S3_EGRESS_ENDPOINT: endpoint,
    S3_REGION: "us-east-1",
    S3_FORCE_PATH_STYLE: "false",
  });
  assert.equal(config.storage.endpoint, endpoint);
  assert.equal(config.livekit.egressEndpoint, endpoint);
  assert.equal(config.storage.forcePathStyle, false);
});
