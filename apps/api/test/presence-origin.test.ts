import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { activity, connect, guest, nextActivity, startApi } from "./presence-client.js";

const video = { countryRoom: "US", mode: "video" };
const salvador = {
  precision: "city", country: "BR", city: "Salvador", latitude: -12.97, longitude: -38.5,
};
const locationHeaders = {
  "CF-IPCountry": "br", "CF-IPCity": "Salvador",
  "CF-IPLatitude": "-12.9714", "CF-IPLongitude": "-38.5014",
};

function configure(context: TestContext, settings: Record<string, string>) {
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name];
    process.env[name] = value;
    context.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

test("a trusted city is private to its Guest in a different Country Room", async (context) => {
  configure(context, { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1" });
  const url = await startApi(context);
  const visitor = await connect(context, url, await guest(url), locationHeaders);
  visitor.emit("presence:select", video);
  assert.deepEqual(await nextActivity(visitor), {
    group: video, online: 1, countries: { BR: 1 }, origin: salvador,
  });
});

test("a local preview city needs a real Guest and respects a per-browser override", async (context) => {
  configure(context, {
    NODE_ENV: "development", LOCAL_TEST_ORIGINS: "true", LOCAL_TEST_CITY: "salvador",
  });
  const url = await startApi(context);
  const visitor = await connect(context, url, await guest(url));
  visitor.emit("presence:select", video);
  assert.deepEqual(await nextActivity(visitor), {
    group: video, online: 1, countries: { BR: 1 }, origin: { ...salvador, simulated: true },
  });
  const peer = await connect(context, url, `${await guest(url)}; ollu.origin=unknown`);
  peer.emit("presence:select", video);
  assert.deepEqual(await nextActivity(peer), {
    group: video, online: 2, countries: { BR: 1 }, origin: { precision: "unknown" },
  });
});

test("production ignores the test city, cookie and untrusted location headers on loopback", async (context) => {
  configure(context, {
    NODE_ENV: "production", LOCAL_TEST_ORIGINS: "true", LOCAL_TEST_CITY: "salvador",
    TRUSTED_PROXIES: "", CLOUDFLARE_TRUSTED_PROXIES: "",
  });
  const url = await startApi(context);
  const cookie = `${await guest(url)}; ollu.origin=new-york`;
  const visitor = await connect(context, url, cookie, locationHeaders);
  visitor.emit("presence:select", video);
  assert.deepEqual(await nextActivity(visitor), {
    group: video, online: 1, countries: {}, origin: { precision: "unknown" },
  });
});

test("invalid city coordinates leave only a trusted country", async (context) => {
  configure(context, { CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1" });
  const url = await startApi(context);
  const visitor = await connect(context, url, await guest(url), {
    ...locationHeaders, "CF-IPLatitude": "90.002",
  });
  visitor.emit("presence:select", video);
  assert.deepEqual(await nextActivity(visitor), {
    group: video, online: 1, countries: { BR: 1 }, origin: { precision: "country", country: "BR" },
  });
});

test("the trusted proxy chain can supply an IPinfo country without attaching a city", async (context) => {
  configure(context, {
    TRUSTED_PROXIES: "127.0.0.1,10.0.0.2",
    CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1",
    IPINFO_TOKEN: "test-token",
  });
  const url = await startApi(context);
  const cookie = await guest(url);
  context.mock.method(globalThis, "fetch", async (input: string) => {
    return Response.json({ country_code: input.endsWith("/9.9.9.9") ? "PT" : "ZZ" });
  });
  const visitor = await connect(context, url, cookie, {
    ...locationHeaders,
    "CF-IPCountry": "XX",
    "X-Forwarded-For": "8.8.4.4, 9.9.9.9, 10.0.0.2",
  });
  visitor.emit("presence:select", video);
  assert.deepEqual(await nextActivity(visitor), {
    group: video, online: 1, countries: { PT: 1 }, origin: { precision: "country", country: "PT" },
  });
});

test("a second network replaces the Guest's country once, including in the original tab", async (context) => {
  configure(context, { NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true" });
  const url = await startApi(context);
  const cookie = await guest(url);
  const first = await connect(context, url, `${cookie}; ollu.origin=salvador`);
  first.emit("presence:select", video);
  await nextActivity(first);
  const other = await connect(context, url, `${cookie}; ollu.origin=PT`);
  other.emit("presence:select", video);
  const current = { online: 1, countries: { PT: 1 }, origin: { precision: "country", country: "PT" } };
  const views = () => Promise.all([nextActivity(first), nextActivity(other)]);
  for (const view of await views()) assert.deepEqual(view, { group: video, ...current });

  const voice = { countryRoom: "US", mode: "voice" };
  first.emit("presence:select", voice);
  for (const view of await views()) assert.deepEqual(view, { group: voice, ...current });
});

test("clients receive only their own origin and the countries in their selected group", async (context) => {
  configure(context, { NODE_ENV: "test", LOCAL_TEST_ORIGINS: "true" });
  const url = await startApi(context);
  async function join(location: string) {
    return connect(context, url, `${await guest(url)}; ollu.origin=${location}`);
  }
  const first = await join("salvador");
  const second = await join("BR");
  const abroad = await join("PT");
  const unknown = await join("unknown");
  const voice = { countryRoom: "US", mode: "voice" };
  const elsewhere = await join("new-york");
  const received: unknown[] = [];
  second.onAny((event: string, view: unknown) => received.push([event, activity(view)]));

  first.emit("presence:select", video);
  const localCity = { ...salvador, simulated: true };
  assert.deepEqual(await nextActivity(first), {
    group: video, online: 1, countries: { BR: 1 }, origin: localCity,
  });

  second.emit("presence:select", video);
  const brazil = { precision: "country", country: "BR" };
  const both = { group: video, online: 2, countries: { BR: 2 } };
  assert.deepEqual(await Promise.all([first, second].map((client) => nextActivity(client))), [
    { ...both, origin: localCity }, { ...both, origin: brazil },
  ]);

  abroad.emit("presence:select", video);
  const portugal = { precision: "country", country: "PT" };
  const across = { group: video, online: 3, countries: { BR: 2, PT: 1 } };
  assert.deepEqual(await Promise.all([first, second, abroad].map((client) => nextActivity(client))), [
    { ...across, origin: localCity }, { ...across, origin: brazil }, { ...across, origin: portugal },
  ]);

  elsewhere.emit("presence:select", voice);
  const newYork = {
    precision: "city", country: "US", city: "New York", latitude: 40.71, longitude: -74.01, simulated: true,
  };
  assert.deepEqual(await nextActivity(elsewhere), {
    group: voice, online: 1, countries: { US: 1 }, origin: newYork,
  });
  unknown.emit("presence:select", video);
  const all = { ...across, online: 4 };
  const clients = [first, second, abroad, unknown];
  assert.deepEqual(await Promise.all(clients.map((client) => nextActivity(client))), [
    { ...all, origin: localCity }, { ...all, origin: brazil },
    { ...all, origin: portugal }, { ...all, origin: { precision: "unknown" } },
  ]);

  abroad.emit("presence:select", voice);
  const remaining = { group: video, online: 3, countries: { BR: 2 } };
  const moved = { group: voice, online: 2, countries: { US: 1, PT: 1 } };
  assert.deepEqual(await Promise.all([...clients, elsewhere].map((client) => nextActivity(client))), [
    { ...remaining, origin: localCity }, { ...remaining, origin: brazil },
    { ...moved, origin: portugal }, { ...remaining, origin: { precision: "unknown" } },
    { ...moved, origin: newYork },
  ]);
  assert.deepEqual(received, [both, across, all, remaining].map((view) =>
    ["presence:view", { ...view, origin: brazil }]));
});
