import assert from "node:assert/strict";
import { countryRoomSchema, countryRoomSuggestionSchema } from "@ollu/contracts";
import { iso31661Alpha2ToAlpha3 } from "iso-3166";
import { randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import { test, type TestContext } from "node:test";
import { createApplication } from "../src/application.js";

const fetchApi = fetch;

test("Country Rooms cover every assigned ISO 3166-1 alpha-2 country code", () => {
  assert.deepEqual(countryRoomSchema.options, Object.keys(iso31661Alpha2ToAlpha3).sort());
  for (const code of ["T1", "ZZ", "UK", "GBR", "pt"]) assert.equal(countryRoomSchema.safeParse(code).success, false);
});

async function getSuggestion(
  context: TestContext,
  env: Record<string, string> = {},
  headers: HeadersInit = {},
  peer?: string,
) {
  for (const [name, value] of Object.entries({
    PRESENCE_NAMESPACE: randomUUID(),
    DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu",
    TRUSTED_PROXIES: "",
    CLOUDFLARE_TRUSTED_PROXIES: "",
    IPINFO_TOKEN: "",
    ...env,
  })) {
    const original = process.env[name];
    process.env[name] = value;
    context.after(() => {
      if (original === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = original;
      }
    });
  }

  const app = await createApplication({ logger: false });
  context.after(() => app.close());
  if (peer) {
    const server: Server = app.getHttpServer();
    server.prependListener("request", (request: IncomingMessage) => {
      Object.defineProperty(request.socket, "remoteAddress", { value: peer, configurable: true });
    });
  }
  await app.listen(0, "127.0.0.1");
  const response = await fetchApi(new URL("/country-room/suggestion", await app.getUrl()), {
    headers,
    signal: AbortSignal.timeout(3_000),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = await response.json();
  return countryRoomSuggestionSchema.strict().parse(body);
}

test("a trusted Cloudflare country can suggest the United States", async (context) => {
  const result = await getSuggestion(
    context,
    { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.0/8" },
    { "CF-Connecting-IP": "8.8.8.8", "CF-IPCountry": "us" },
  );
  assert.deepEqual(result, { countryRoom: "US" });
});

function mockIpinfo(
  context: TestContext,
  respond: typeof fetch = async () => Response.json({ country_code: "US" }),
) {
  return context.mock.method(globalThis, "fetch", respond);
}

test("direct traffic uses the server-resolved public IP for IPinfo Lite", async (context) => {
  const ipinfo = mockIpinfo(context);

  const result = await getSuggestion(context, { IPINFO_TOKEN: "test-token" }, {}, "::ffff:8.8.4.4");

  assert.deepEqual(result, { countryRoom: "US" });
  assert.equal(ipinfo.mock.callCount(), 1);
  const [call] = ipinfo.mock.calls;
  assert.ok(call);
  const [url, options] = call.arguments;
  assert.equal(String(url), "https://api.ipinfo.io/lite/8.8.4.4");
  assert.equal(new Headers(options?.headers).get("authorization"), "Bearer test-token");
});

test("IPinfo Lite uses the trusted Cloudflare visitor IP when its country is unavailable", async (context) => {
  const ipinfo = mockIpinfo(context);
  const result = await getSuggestion(
    context,
    { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1", IPINFO_TOKEN: "test-token" },
    { "CF-Connecting-IP": "2001:4860:4860::8888", "CF-IPCountry": "XX" },
  );
  assert.deepEqual(result, { countryRoom: "US" });
  assert.equal(ipinfo.mock.callCount(), 1);
  assert.equal(String(ipinfo.mock.calls[0]?.arguments[0]), "https://api.ipinfo.io/lite/2001%3A4860%3A4860%3A%3A8888");
});

for (const country of ["T1", "ZZ"]) {
  test(`IPinfo Lite is used when Cloudflare sends unusable country ${country}`, async (context) => {
    const ipinfo = mockIpinfo(context);
    const result = await getSuggestion(
      context,
      { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1", IPINFO_TOKEN: "test-token" },
      { "CF-Connecting-IP": "8.8.8.8", "CF-IPCountry": country },
    );
    assert.deepEqual(result, { countryRoom: "US" });
    assert.equal(ipinfo.mock.callCount(), 1);
  });
}

test("IPinfo Lite uses the first client address outside the trusted proxy chain", async (context) => {
  const ipinfo = mockIpinfo(context);
  const result = await getSuggestion(
    context,
    { TRUSTED_PROXIES: "127.0.0.1, 10.0.0.2", IPINFO_TOKEN: "test-token" },
    { "X-Forwarded-For": "8.8.4.4, 9.9.9.9, 10.0.0.2" },
  );
  assert.deepEqual(result, { countryRoom: "US" });
  assert.equal(ipinfo.mock.callCount(), 1);
  assert.equal(String(ipinfo.mock.calls[0]?.arguments[0]), "https://api.ipinfo.io/lite/9.9.9.9");
});

test("a malformed Cloudflare IP falls back to the trusted proxy chain", async (context) => {
  const ipinfo = mockIpinfo(context);
  const result = await getSuggestion(
    context,
    {
      TRUSTED_PROXIES: "127.0.0.1",
      CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1",
      IPINFO_TOKEN: "test-token",
    },
    {
      "CF-Connecting-IP": "8.8.4.4, 8.8.8.8",
      "CF-IPCountry": "US, BR",
      "X-Forwarded-For": "9.9.9.9",
    },
  );
  assert.deepEqual(result, { countryRoom: "US" });
  assert.equal(ipinfo.mock.callCount(), 1);
  assert.equal(String(ipinfo.mock.calls[0]?.arguments[0]), "https://api.ipinfo.io/lite/9.9.9.9");
});

test("forwarded geolocation information has no authority for an untrusted peer", async (context) => {
  const ipinfo = mockIpinfo(context);
  const result = await getSuggestion(
    context,
    {
      TRUSTED_PROXIES: "192.0.2.1",
      CLOUDFLARE_TRUSTED_PROXIES: "192.0.2.1",
      IPINFO_TOKEN: "test-token",
    },
    {
      "CF-Connecting-IP": "8.8.8.8",
      "CF-IPCountry": "US",
      "X-Forwarded-For": "8.8.8.8, 192.0.2.1",
    },
  );
  assert.deepEqual(result, { countryRoom: "BR" });
  assert.equal(ipinfo.mock.callCount(), 0);
});

for (const country of ["BR", "GB", "JP"]) {
  test(`Cloudflare country ${country} is suggested without contacting IPinfo Lite`, async (context) => {
    const ipinfo = mockIpinfo(context);
    const result = await getSuggestion(
      context,
      { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1", IPINFO_TOKEN: "test-token" },
      { "CF-Connecting-IP": "8.8.8.8", "CF-IPCountry": country },
    );
    assert.deepEqual(result, { countryRoom: country });
    assert.equal(ipinfo.mock.callCount(), 0);
  });
}

for (const peer of ["10.0.0.5", "100.64.0.1", "192.0.2.1", "3fff::1", "ff02::1"]) {
  test(`the suggestion does not send non-public address ${peer} to IPinfo Lite`, async (context) => {
    const ipinfo = mockIpinfo(context);
    const result = await getSuggestion(context, { IPINFO_TOKEN: "test-token" }, {}, peer);
    assert.deepEqual(result, { countryRoom: "BR" });
    assert.equal(ipinfo.mock.callCount(), 0);
  });
}

test("a public peer gets Brazil when geolocation is disabled", async (context) => {
  const ipinfo = mockIpinfo(context);
  const result = await getSuggestion(context, {}, {}, "8.8.8.8");
  assert.deepEqual(result, { countryRoom: "BR" });
  assert.equal(ipinfo.mock.callCount(), 0);
});

test("an IPinfo Lite country from outside the Americas is a valid suggestion", async (context) => {
  mockIpinfo(context, async () => Response.json({ country_code: "pt" }));
  const result = await getSuggestion(context, { IPINFO_TOKEN: "test-token" }, {}, "8.8.8.8");
  assert.deepEqual(result, { countryRoom: "PT" });
});

const providerFailures: Record<string, typeof fetch> = {
  "unsupported country": async () => Response.json({ country_code: "ZZ" }),
  "invalid payload": async () => Response.json({ country_code: { code: "US" } }),
  "HTTP error": async () => new Response("Unavailable", { status: 503 }),
  "network failure": async () => {
    throw new TypeError("fetch failed");
  },
};

for (const [scenario, respond] of Object.entries(providerFailures)) {
  test(`the suggestion falls back to Brazil after an IPinfo Lite ${scenario}`, async (context) => {
    const ipinfo = mockIpinfo(context, respond);
    const result = await getSuggestion(context, { IPINFO_TOKEN: "test-token" }, {}, "8.8.8.8");
    assert.deepEqual(result, { countryRoom: "BR" });
    assert.equal(ipinfo.mock.callCount(), 1);
  });
}

test("the suggestion falls back to Brazil when the IPinfo Lite response body times out", async (context) => {
  const ipinfo = mockIpinfo(context, async (_url, options) => {
    const signal = options?.signal;
    assert.ok(signal);
    return new Response(new ReadableStream({
      start(controller) {
        signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
      },
    }));
  });
  const result = await getSuggestion(context, { IPINFO_TOKEN: "test-token" }, {}, "8.8.8.8");
  assert.deepEqual(result, { countryRoom: "BR" });
  assert.equal(ipinfo.mock.callCount(), 1);
  assert.equal(ipinfo.mock.calls[0]?.arguments[1]?.signal?.aborted, true);
});
