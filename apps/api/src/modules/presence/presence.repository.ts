import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import {
  availableCountriesSchema,
  originCountrySchema,
  presenceCityKey,
  presenceCityLimit,
  presenceCitySchema,
  presenceGroupSchema,
  type PresenceCity,
  type PresenceGroup,
  type PresenceResume,
  type VisitorOrigin,
} from "@ollu/contracts";
import { Redis } from "ioredis";
import { AppConfig } from "../../config/config.module.js";
import { membership } from "../matchmaking/membership.js";

function groupKey(group: PresenceGroup) {
  return `${group.countryRoom}:${group.mode}`;
}

type GroupTotals = {
  group: PresenceGroup;
  online: number;
  countries: Record<string, number>;
  cities: PresenceCity[];
};

function preview(
  totals: Map<string, GroupTotals>, selected: GroupTotals, origin: string,
): GroupTotals {
  // An unlocated observer can browse the selection but cannot be a destination.
  if (!origin) return { ...selected, cities: [...selected.cities] };

  // A → B sees only B → A in the same mode. For A → A the aggregate
  // already includes the viewer. For A → B their marker comes from origin.
  const { group } = selected;
  const target = group.countryRoom;
  const reverse = totals.get(`${origin}:${group.mode}`);
  const count = reverse?.countries[target] ?? 0;
  const countries: Record<string, number> = { [origin]: 1 };
  if (count) countries[target] = count;
  return {
    group, countries,
    online: origin === target ? count : count + 1,
    cities: reverse?.cities.filter((city) => city.country === target) ?? [],
  };
}

export type PresenceConnection = {
  guestId: string;
  tab: string;
  origin?: VisitorOrigin;
};

function publicOrigin(origin?: VisitorOrigin) {
  if (!origin || origin.precision === "unknown") return { key: "", marker: "" };
  if (origin.precision === "country") return { key: origin.country, marker: "" };
  // Keep the per-connection estimate in the gateway. Redis only sees a coarse marker.
  const marker = JSON.stringify({
    city: origin.city,
    region: origin.region,
    latitude: Number(origin.latitude.toFixed(1)),
    longitude: Number(origin.longitude.toFixed(1)),
  });
  return { key: presenceCityKey(origin), marker };
}

function prioritizeCities(cities: PresenceCity[], room: string) {
  cities.sort((a, b) => b.count - a.count ||
    a.country.localeCompare(b.country) || a.city.localeCompare(b.city));
  if (cities.length <= presenceCityLimit) return;
  // Preserve a destination for the selected Country Room even in a busy group.
  const local = cities.find((city) => city.country === room);
  cities.length = presenceCityLimit;
  if (local && !cities.includes(local)) cities[presenceCityLimit - 1] = local;
}

const leaseMs = 12_000;
const graceMs = 30_000;
const clock = `
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
`;

// Origins are empty, a country, or a normalized country:city:region key. One Guest
// contributes to each applicable total once, regardless of their open tabs.
const counts = `
local matchPrefix, _, groups, totals, departures, origins, revisions, markers, countries = unpack(KEYS)
-- A target change can check country availability in the same atomic operation.
local function countCountry(code, delta)
  if redis.call("HINCRBY", countries, code, delta) == 0 then redis.call("HDEL", countries, code) end
end
-- Upgrade a live namespace from its existing group totals. The empty field
-- keeps the index initialized even when there are no located Guests.
if redis.call("EXISTS", countries) == 0 then
  redis.call("HSET", countries, "", 0)
  local fields = redis.call("HGETALL", totals)
  for i = 1, #fields, 2 do
    local code = string.match(fields[i], "^%u%u:%l+:(%u%u)$")
    if code then countCountry(code, fields[i + 1]) end
  end
  redis.call("EXPIRE", countries, 90)
end
local function count(group, origin, delta, marker)
  redis.call("HINCRBY", totals, group, delta)
  if not origin or origin == "" then return end
  local code = string.sub(origin, 1, 2)
  countCountry(code, delta)
  local country = group .. ":" .. code
  if redis.call("HINCRBY", totals, country, delta) == 0 then
    redis.call("HDEL", totals, country)
  end
  if #origin > 2 then
    local city = group .. ":" .. origin
    if redis.call("HINCRBY", totals, city, delta) == 0 then
      redis.call("HDEL", totals, city)
      redis.call("HDEL", markers, city)
    elseif delta > 0 then
      -- Keep the point fixed while Guests in the same city arrive and leave.
      redis.call("HSETNX", markers, city, marker)
    end
  end
end

local function removeMembership(id)
  local group = redis.call("HGET", groups, id)
  if group then count(group, redis.call("HGET", origins, id), -1) end
  redis.call("HDEL", origins, id)
  redis.call("HDEL", groups, id)
  redis.call("HDEL", revisions, id)
  redis.call("SREM", matchPrefix .. "interruptions", id)
  redis.call("SREM", matchPrefix .. "denied", id)
  if redis.call("HEXISTS", matchPrefix .. "states", id) == 0 then
    redis.call("HDEL", matchPrefix .. "versions", id)
  end
  redis.call("ZREM", departures, id)
end

local function expireDepartures()
  local expired = redis.call("ZRANGEBYSCORE", departures, "-inf", now, "LIMIT", 0, 1024)
  for _, id in ipairs(expired) do removeMembership(id) end
end
`;

// Only an accepted selection may move an identity. Heartbeats extend the
// connection's lease without re-applying a tab's earlier selection.
const updateMembership = membership + counts + `
local tabs = KEYS[10]
local id, tab, operation, group, origin, marker, expected, override = unpack(ARGV)
local previous = redis.call("HGET", groups, id)
local revision = 1
redis.call("ZREMRANGEBYSCORE", tabs, "-inf", now)

if operation == "revoke" then
  stopParticipation(id, true)
  removeMembership(id)
  redis.call("DEL", tabs)
  return 1
end

if operation == "disconnect" then
  if redis.call("ZREM", tabs, tab) == 0 then return 0 end
  -- Unwind a local override only if another connection has not replaced it.
  if override and previous and override ~= origin and redis.call("HGET", origins, id) == override then
    if string.sub(override, 1, 2) ~= string.sub(origin, 1, 2) then stopParticipation(id, false) end
    count(previous, override, -1)
    redis.call("HSET", origins, id, origin)
    count(previous, origin, 1, marker)
  end
  if redis.call("ZCARD", tabs) == 0 then
    redis.call("ZADD", departures, now + ${graceMs}, id)
  end
  return 1
end

if operation == "select" or operation == "resume" or operation == "origin" or operation == "simulate" then
  -- With no subscribers there may have been no snapshot since departure.
  local deadline = previous and tonumber(redis.call("ZSCORE", departures, id))
  if deadline and deadline <= now then
    removeMembership(id)
    previous = nil
  end
  -- A saved preference seeds a new membership. An offline edit is safe to
  -- apply only while no other tab has made a more recent explicit choice.
  local subscribed = previous and redis.call("ZSCORE", tabs, tab)
  if operation == "origin" and not subscribed then return 0 end
  local previousOrigin = redis.call("HGET", origins, id) or ""
  -- A room change on an existing tab preserves the most recent origin.
  if subscribed and operation ~= "origin" then
    origin = previousOrigin
    if #origin > 2 then marker = redis.call("HGET", markers, previous .. ":" .. origin) end
  end
  local current = redis.call("HGET", revisions, id)
  -- Serialize edits and starts across tabs. An ignored edit must still acknowledge
  -- the accepted revision so its client can reconcile without reconnecting.
  local locked = previous and redis.call("HEXISTS", matchPrefix .. "states", id) == 1
  local preserve = locked or operation == "origin" or (operation == "resume" and previous and current ~= expected)
  local target, source = string.sub(group, 1, 2), string.sub(origin, 1, 2)
  local explicit = operation == "select" or expected ~= ""
  if explicit and not preserve and target ~= string.sub(previous or "", 1, 2) and target ~= source then
    -- The site may have been idle. Check after expiry and exclude a returning
    -- Guest's old location if this tab is on a different network.
    expireDepartures()
    local leaving = target == string.sub(previousOrigin, 1, 2) and 1 or 0
    if tonumber(redis.call("HGET", countries, target) or 0) <= leaving then
      preserve = previous
      -- Fall back to the suggestion on a first choice that raced a departure.
      if not previous then group = (source ~= "" and source or "BR") .. string.sub(group, 3) end
    end
  end
  if preserve then
    group = previous
    revision = tonumber(current)
  elseif not current then
    -- A delayed edit must not match a new membership after the grace period.
    -- Seed once from Redis microseconds and only increment within this lease.
    local initial = time[1] .. string.format("%06d", tonumber(time[2]))
    redis.call("HSET", revisions, id, initial)
    revision = tonumber(initial)
  else
    revision = redis.call("HINCRBY", revisions, id, 1)
  end
  if locked and source ~= string.sub(previousOrigin, 1, 2) then stopParticipation(id, false) end
  if previous ~= group or previousOrigin ~= origin then
    if previous then count(previous, previousOrigin, -1) end
    redis.call("HSET", groups, id, group)
    redis.call("HSET", origins, id, origin)
    count(group, origin, 1, marker)
  end
elseif not previous or not redis.call("ZSCORE", tabs, tab) then
  return 0
end

redis.call("ZADD", tabs, now + ${leaseMs}, tab)
if operation == "simulate" then enqueueSimulation(id, tab, group) end
if string.sub(id, 1, 11) == "simulation:" then
  renewSimulation(id, now + ${leaseMs})
  redis.call("ZADD", departures, now + ${leaseMs}, id)
else
  redis.call("ZADD", departures, now + ${leaseMs + graceMs}, id)
end
redis.call("PEXPIRE", tabs, ${leaseMs})
-- Bound abandoned namespaces even if every worker stops.
for _, key in ipairs({groups, totals, departures, origins, revisions, markers, countries}) do redis.call("EXPIRE", key, 90) end
return revision
`;

// Redis serializes this bounded sweep against reconnects and other workers.
// Read the current group of each local Guest and the totals in the same batch.
const readSnapshot = clock + counts + `
expireDepartures()
local memberships = {}
for index, id in ipairs(ARGV) do
  memberships[index] = {
    redis.call("HGET", groups, id), redis.call("HGET", revisions, id), redis.call("HGET", origins, id)
  }
end
return {redis.call("HGETALL", totals), memberships, redis.call("HGETALL", markers), redis.call("HKEYS", countries)}
`;

@Injectable()
export class PresenceRepository implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;
  private readonly matchPrefix: string;
  private readonly keys: string[];

  constructor(config: AppConfig) {
    this.prefix = `${config.presenceNamespace}:presence:`;
    this.matchPrefix = `${config.presenceNamespace}:match:`;
    this.keys = ["groups", "totals", "departures", "origins", "revisions", "markers", "countries"]
      .map((name) => this.prefix + name);
    this.keys.unshift(this.matchPrefix, this.prefix);
    this.redis = new Redis(config.redisUrl, {
      commandTimeout: 2_000,
      maxRetriesPerRequest: 1,
      enableAutoPipelining: true,
    });
    // Callers handle command failures. Keep connection details out of logs.
    this.redis.on("error", () => {});
  }

  select(connection: PresenceConnection, operation: "select" | "resume" | "simulate", group: PresenceResume) {
    return this.update(connection, operation, group);
  }

  changeOrigin(guestId: string, tab: string, origin: VisitorOrigin) {
    return this.update({ guestId, tab, origin }, "origin");
  }

  revoke(guestId: string) {
    return this.update({ guestId, tab: "" }, "revoke");
  }

  async participants() {
    // Check once per namespace, including Guests whose only worker stopped.
    if (!await this.redis.set(this.matchPrefix + "access-check", "1", "PX", 400, "NX")) return [];
    const [active, denied] = await Promise.all([
      this.redis.hkeys(this.matchPrefix + "states"),
      this.redis.smembers(this.matchPrefix + "denied"),
    ]);
    return [...active, ...denied].filter((id) => !id.startsWith("simulation:"));
  }

  async ownsTab(id: string, tab: string) {
    const result = await this.redis.eval(clock + `
      return tonumber(redis.call("ZSCORE", KEYS[1], ARGV[1]) or "0") > now and 1 or 0
    `, 1, this.prefix + "tabs:" + id, tab);
    return result === 1;
  }

  heartbeat(id: string, tab: string) {
    return this.update({ guestId: id, tab }, "heartbeat");
  }

  disconnect(id: string, tab: string, restore?: { original: VisitorOrigin; override: VisitorOrigin }) {
    return this.update({ guestId: id, tab, origin: restore?.original }, "disconnect", undefined, restore?.override);
  }

  private async update(
    { guestId, tab, origin }: PresenceConnection, operation: string, group?: PresenceResume, override?: VisitorOrigin,
  ) {
    const { key, marker } = publicOrigin(origin);
    const result = await this.redis.eval(
      updateMembership, this.keys.length + 1, ...this.keys, this.prefix + "tabs:" + guestId,
      guestId, tab, operation, group ? groupKey(group) : "", key, marker, group?.ifRevision ?? "",
      ...(override ? [publicOrigin(override).key] : []),
    );
    if (typeof result !== "number") throw new Error("Invalid membership result");
    return result;
  }

  async snapshot(guests: string[]) {
    const result = await this.redis.eval(readSnapshot, this.keys.length, ...this.keys, ...guests);
    if (!Array.isArray(result) || !Array.isArray(result[0]) || !Array.isArray(result[1]) ||
      !Array.isArray(result[2]) || !Array.isArray(result[3])) {
      throw new Error("Invalid presence snapshot");
    }
    const [pairs, memberships, markers, countries] = result;
    const availableCountries = availableCountriesSchema.parse(countries.filter((code) => code !== "").sort());
    const metadata = new Map<string, string>();
    for (let i = 0; i < markers.length; i += 2) {
      const field: unknown = markers[i];
      const marker: unknown = markers[i + 1];
      if (typeof field !== "string" || typeof marker !== "string") throw new Error("Invalid presence marker");
      metadata.set(field, marker);
    }
    const cities = new Map<string, PresenceCity>();
    const totals = new Map<string, GroupTotals>();
    for (let i = 0; i < pairs.length; i += 2) {
      const field: unknown = pairs[i];
      const count = Number(pairs[i + 1]);
      if (typeof field !== "string" || !Number.isSafeInteger(count) || count < 0) {
        throw new Error("Invalid presence total");
      }
      const [room, mode, country, city] = field.split(":");
      const key = `${room}:${mode}`;
      const summary: GroupTotals = totals.get(key) ?? {
        group: presenceGroupSchema.parse({ countryRoom: room, mode }),
        online: 0, countries: {}, cities: [],
      };
      if (city) {
        const raw = metadata.get(field);
        if (!raw) throw new Error("Missing presence marker");
        const marker = presenceCitySchema.parse({ ...JSON.parse(raw), country, count });
        cities.set(field, marker);
        summary.cities.push(marker);
      } else if (country) summary.countries[originCountrySchema.parse(country)] = count;
      else summary.online = count;
      totals.set(key, summary);
    }
    // Share one projection per origin, target and mode across every local tab.
    const previews = new Map<string, GroupTotals & { signature: string }>();
    const views = guests.map((_, index) => {
      const membership: unknown = memberships[index];
      if (!Array.isArray(membership)) return;
      const [key, value, origin] = membership;
      const revision = Number(value);
      if (typeof key !== "string" || !Number.isSafeInteger(revision) || revision < 1 ||
        typeof origin !== "string") return;
      const selected = totals.get(key);
      const country = origin.slice(0, 2);
      if (selected && selected.online > 0 && (!country || selected.countries[country])) {
        const route = `${country}:${key}`;
        let summary = previews.get(route);
        if (!summary) {
          const activity = preview(totals, selected, country);
          prioritizeCities(activity.cities, activity.group.countryRoom);
          summary = { ...activity, signature: JSON.stringify(activity) };
          previews.set(route, summary);
        }
        const city = origin.length > 2 ? cities.get(`${key}:${origin}`) : undefined;
        return { summary, revision, origin, country, city };
      }
    });
    return { views, availableCountries };
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
