import assert from "node:assert/strict";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { test } from "node:test";
import { AppConfig } from "../src/config/config.module.js";
import { ResolveVisitorOriginService } from "../src/modules/geolocation/services/resolve-visitor-origin.service.js";

const local = { DATABASE_URL: "postgresql://localhost/ollu", NODE_ENV: "development", LOCAL_GEOJS: "true" };

function request(address = "127.0.0.1") {
  const socket = new Socket();
  Object.defineProperty(socket, "remoteAddress", { value: address });
  const message = new IncomingMessage(socket);
  message.headers = { cookie: "ollu.origin=salvador", "user-agent": "local browser" };
  return message;
}

test("local development asks for this machine's estimate once without forwarding visitor data", async (context) => {
  const service = new ResolveVisitorOriginService(new AppConfig(local));
  const get = context.mock.method(globalThis, "fetch", async () => Response.json({
    ip: "192.0.2.1", city: "São Paulo", country_code: "BR", latitude: "-23.5505", longitude: "-46.6333",
  }));
  const expected = { country: "BR", precision: "city", city: "São Paulo", latitude: -23.55, longitude: -46.63 };
  assert.deepEqual(await Promise.all([service.execute(request()), service.execute(request())]), [expected, expected]);
  assert.deepEqual(await service.execute(request()), expected);
  assert.equal(get.mock.callCount(), 1);
  const [url, options] = get.mock.calls[0]!.arguments;
  assert.equal(url, "https://get.geojs.io/v1/ip/geo.json");
  assert.equal(options?.headers, undefined);
  assert.equal(options?.body, undefined);
  assert.equal(options?.redirect, "error");
  assert.ok(options?.signal);
});

test("loopback lookup never runs on production, proxied or non-local requests, or without opt-in", async (context) => {
  const get = context.mock.method(globalThis, "fetch", async () => Response.json({}));
  for (const env of [
    { NODE_ENV: "production" }, { NODE_ENV: "test" }, { NODE_ENV: undefined },
    { LOCAL_GEOJS: undefined }, { API_HOST: "0.0.0.0" }, { WEB_ORIGIN: "https://app.example.org" },
    { TRUSTED_PROXIES: "127.0.0.1" }, { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1" },
  ]) {
    const service = new ResolveVisitorOriginService(new AppConfig({ ...local, ...env }));
    assert.deepEqual(await service.execute(request()), { precision: "unknown" });
  }
  const service = new ResolveVisitorOriginService(new AppConfig(local));
  assert.deepEqual(await service.execute(request("192.0.2.1")), { precision: "unknown" });
  assert.equal(get.mock.callCount(), 0);
});

test("incomplete and unavailable estimates never create a city", async (context) => {
  const get = context.mock.method(globalThis, "fetch", async () => Response.json({
    country_code: "US", city: "Boston", latitude: "999", longitude: "-71",
  }));
  const resolve = () => new ResolveVisitorOriginService(new AppConfig(local)).execute(request());
  assert.deepEqual(await resolve(), { precision: "country", country: "US" });
  get.mock.mockImplementation(async () => new Response("unavailable", { status: 503 }));
  assert.deepEqual(await resolve(), { precision: "unknown" });
  get.mock.mockImplementation(async () => { throw new Error("offline"); });
  assert.deepEqual(await resolve(), { precision: "unknown" });
});
