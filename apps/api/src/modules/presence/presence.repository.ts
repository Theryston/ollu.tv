import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import {
  originCountrySchema,
  presenceGroupSchema,
  type PresenceGroup,
  type PresenceResume,
} from "@ollu/contracts";
import { Redis } from "ioredis";
import { AppConfig } from "../../config/config.module.js";

function groupKey(group: PresenceGroup) {
  return `${group.countryRoom}:${group.mode}`;
}

export type PresenceConnection = {
  guestId: string;
  tab: string;
  country?: string;
};

const leaseMs = 12_000;
const graceMs = 30_000;
const clock = `
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
`;

// A single hash stores both kinds of totals (e.g. US:video and US:video:BR).
// Store only the current country code for each active Guest.
const counts = `
local groups, totals, departures, origins, revisions = unpack(KEYS)
local function count(group, country, delta)
  redis.call("HINCRBY", totals, group, delta)
  if country and country ~= "" then
    local field = group .. ":" .. country
    if redis.call("HINCRBY", totals, field, delta) == 0 then
      redis.call("HDEL", totals, field)
    end
  end
end

local function remove(id)
  local group = redis.call("HGET", groups, id)
  if group then count(group, redis.call("HGET", origins, id), -1) end
  redis.call("HDEL", origins, id)
  redis.call("HDEL", groups, id)
  redis.call("HDEL", revisions, id)
  redis.call("ZREM", departures, id)
end
`;

// Only an accepted selection may move an identity. Heartbeats extend the
// connection's lease without re-applying a tab's earlier selection.
const updateMembership = clock + counts + `
local tabs = KEYS[6]
local id, tab, operation, group, country, expected = unpack(ARGV)
local previous = redis.call("HGET", groups, id)
local revision = 1
redis.call("ZREMRANGEBYSCORE", tabs, "-inf", now)

if operation == "revoke" then
  remove(id)
  redis.call("DEL", tabs)
  return 1
end

if operation == "disconnect" then
  if redis.call("ZREM", tabs, tab) == 0 then return 0 end
  if redis.call("ZCARD", tabs) == 0 then
    redis.call("ZADD", departures, now + ${graceMs}, id)
  end
  return 1
end

if operation == "select" or operation == "resume" then
  -- With no subscribers there may have been no snapshot since departure.
  local deadline = previous and tonumber(redis.call("ZSCORE", departures, id))
  if deadline and deadline <= now then
    remove(id)
    previous = nil
  end
  -- A saved preference seeds a new membership. An offline edit is safe to
  -- apply only while no other tab has made a more recent explicit choice.
  local current = redis.call("HGET", revisions, id)
  if operation == "resume" and previous and current ~= expected then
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
  local previousCountry = redis.call("HGET", origins, id) or ""
  -- Only a new connection supplies an estimate. A choice made in an older
  -- tab must not restore the country it had before a network change.
  if redis.call("ZSCORE", tabs, tab) then country = previousCountry end
  if previous ~= group or previousCountry ~= country then
    if previous then count(previous, previousCountry, -1) end
    redis.call("HSET", groups, id, group)
    redis.call("HSET", origins, id, country)
    count(group, country, 1)
  end
elseif not previous or not redis.call("ZSCORE", tabs, tab) then
  return 0
end

redis.call("ZADD", tabs, now + ${leaseMs}, tab)
redis.call("ZADD", departures, now + ${leaseMs + graceMs}, id)
redis.call("PEXPIRE", tabs, ${leaseMs})
-- Bound abandoned namespaces even if every worker stops.
for _, key in ipairs({groups, totals, departures, origins, revisions}) do redis.call("EXPIRE", key, 90) end
return revision
`;

// Redis serializes this bounded sweep against reconnects and other workers.
// Read the current group of each local Guest and the totals in the same batch.
const readSnapshot = clock + counts + `
local expired = redis.call("ZRANGEBYSCORE", departures, "-inf", now, "LIMIT", 0, 1024)
for _, id in ipairs(expired) do remove(id) end
local memberships = {}
for index, id in ipairs(ARGV) do
  memberships[index] = {
    redis.call("HGET", groups, id), redis.call("HGET", revisions, id), redis.call("HGET", origins, id)
  }
end
return {redis.call("HGETALL", totals), memberships}
`;

@Injectable()
export class PresenceRepository implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;
  private readonly keys: string[];

  constructor(config: AppConfig) {
    this.prefix = `${config.presenceNamespace}:presence:`;
    this.keys = ["groups", "totals", "departures", "origins", "revisions"].map((name) => this.prefix + name);
    this.redis = new Redis(config.redisUrl, {
      commandTimeout: 2_000,
      maxRetriesPerRequest: 1,
      enableAutoPipelining: true,
    });
    // Callers handle command failures. Keep connection details out of logs.
    this.redis.on("error", () => {});
  }

  select(connection: PresenceConnection, operation: "select" | "resume", group: PresenceResume) {
    return this.update(connection, operation, group);
  }

  revoke(guestId: string) {
    return this.update({ guestId, tab: "" }, "revoke");
  }

  heartbeat(id: string, tab: string) {
    return this.update({ guestId: id, tab }, "heartbeat");
  }

  disconnect(id: string, tab: string) {
    return this.update({ guestId: id, tab }, "disconnect");
  }

  private async update(
    { guestId, tab, country }: PresenceConnection, operation: string, group?: PresenceResume,
  ) {
    const result = await this.redis.eval(
      updateMembership, this.keys.length + 1, ...this.keys, this.prefix + "tabs:" + guestId,
      guestId, tab, operation, group ? groupKey(group) : "", country ?? "", group?.ifRevision ?? "",
    );
    if (typeof result !== "number") throw new Error("Invalid membership result");
    return result;
  }

  async snapshot(guests: string[]) {
    const result = await this.redis.eval(readSnapshot, this.keys.length, ...this.keys, ...guests);
    if (!Array.isArray(result) || !Array.isArray(result[0]) || !Array.isArray(result[1])) {
      throw new Error("Invalid presence snapshot");
    }
    const [pairs, memberships] = result;
    const totals = new Map<string, {
      group: PresenceGroup; online: number; countries: Record<string, number>; signature: string;
    }>();
    for (let i = 0; i < pairs.length; i += 2) {
      const field: unknown = pairs[i];
      const count = Number(pairs[i + 1]);
      if (typeof field !== "string" || !Number.isSafeInteger(count) || count < 0) {
        throw new Error("Invalid presence total");
      }
      const [room, mode, country] = field.split(":");
      const key = `${room}:${mode}`;
      const summary = totals.get(key) ?? {
        group: presenceGroupSchema.parse({ countryRoom: room, mode }),
        online: 0, countries: {}, signature: "",
      };
      if (country) summary.countries[originCountrySchema.parse(country)] = count;
      else summary.online = count;
      totals.set(key, summary);
    }
    // Compare once per group, including changes where the total stayed the same.
    for (const summary of totals.values()) summary.signature = JSON.stringify(summary);
    return guests.map((_, index) => {
      const membership: unknown = memberships[index];
      if (!Array.isArray(membership)) return;
      const [key, value, country] = membership;
      const revision = Number(value);
      if (typeof key !== "string" || !Number.isSafeInteger(revision) || revision < 1 ||
        typeof country !== "string") return;
      const summary = totals.get(key);
      if (summary && summary.online > 0 && (!country || summary.countries[country])) {
        return { summary, revision, country };
      }
    });
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
