// All transitions run in Redis. Presence and matchmaking use the same server clock.
export const transitions = `
local prefix, presence = unpack(KEYS)
local states, versions = prefix .. "states", prefix .. "versions"
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)

local function version(id)
  return tonumber(redis.call("HGET", versions, id) or "0")
end

local function load(id)
  local value = redis.call("HGET", states, id)
  if value then return cjson.decode(value) end
end

local function save(state)
  state.version = redis.call("HINCRBY", versions, state.id, 1)
  redis.call("HSET", states, state.id, cjson.encode(state))
end

local function waiting(state)
  return prefix .. "waiting:" .. state.origin .. ":" .. state.group.countryRoom .. ":" .. state.group.mode
end

local function enqueue(state)
  state.status = "searching"
  redis.call("ZADD", waiting(state), state.startedAt, state.id)
  save(state)
end

local function subscribed(id, tab)
  return tonumber(redis.call("ZSCORE", presence .. "tabs:" .. id, tab) or "0") > now
end

local function country(id)
  return string.sub(redis.call("HGET", presence .. "origins", id) or "", 1, 2)
end
`;

export const start = transitions + `
local id, tab, expected, target, mode, searchId = unpack(ARGV)
if not subscribed(id, tab) then return "unavailable" end
if redis.call("HGET", presence .. "groups", id) ~= target .. ":" .. mode then return "selection-changed" end
local state = load(id)
if state then return cjson.encode(state) end
if version(id) ~= tonumber(expected) then return "stale" end
local origin = country(id)
if origin == "" then return "unknown-origin" end
state = {
  id = id, tab = tab, origin = origin, group = {countryRoom = target, mode = mode},
  startedAt = now, searchId = searchId
}
enqueue(state)
return cjson.encode(state)
`;

export const cancel = transitions + `
local id, tab, searchId = unpack(ARGV)
local state = load(id)
if not state or (searchId and state.searchId ~= searchId) then return "stale" end
if state.tab ~= tab then return "not-controller" end
redis.call("ZREM", waiting(state), id)
redis.call("HDEL", states, id)
return redis.call("HINCRBY", versions, id, 1)
`;

// Skip unchanged views even if other people have joined the same waiting set.
export const changes = `
local states, versions = KEYS[1] .. "states", KEYS[1] .. "versions"
local updated = {}
for i = 1, #ARGV, 2 do
  local id = ARGV[i]
  local version = redis.call("HGET", versions, id) or "0"
  if version ~= ARGV[i + 1] then
    table.insert(updated, {(i - 1) / 2, tonumber(version), redis.call("HGET", states, id)})
  end
end
return updated
`;
