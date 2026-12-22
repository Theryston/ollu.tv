// All transitions run in Redis. Presence and matchmaking use the same server clock.
export const transitions = `
local prefix, presence = unpack(KEYS)
local states, versions = prefix .. "states", prefix .. "versions"
local due = prefix .. "due"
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

local function reciprocal(state)
  return prefix .. "waiting:" .. state.group.countryRoom .. ":" .. state.origin .. ":" .. state.group.mode
end

local function searching(state)
  return state.status == "searching" or state.status == "waiting-for-new"
end

local function unqueue(state)
  local pool = waiting(state)
  redis.call("ZREM", pool, state.id)
  redis.call("ZREM", pool .. ":priority", state.id)
  if redis.call("SREM", pool .. ":repeats", state.id) == 1 then
    for _, id in ipairs(redis.call("SMEMBERS", reciprocal(state) .. ":repeats")) do
      redis.call("ZADD", due, now, id)
    end
  end
end

local function available(state)
  local pool = waiting(state)
  redis.call("ZADD", pool, state.startedAt, state.id)
  if state.losses == 2 then redis.call("ZADD", pool .. ":priority", state.startedAt, state.id) end
end

local function enqueue(state)
  state.status = "searching"
  state.availableAt = now
  state.peer, state.attemptId, state.deadline, state.acknowledged = nil, nil, nil, nil
  redis.call("ZADD", due, now, state.id)
  save(state)
end

local function subscribed(id, tab)
  return tonumber(redis.call("ZSCORE", presence .. "tabs:" .. id, tab) or "0") > now
end

local function country(id)
  return string.sub(redis.call("HGET", presence .. "origins", id) or "", 1, 2)
end

local function reachable(state)
  return subscribed(state.id, state.tab) and country(state.id) == state.origin
end

local function remove(state)
  unqueue(state)
  redis.call("ZREM", due, state.id)
  redis.call("HDEL", states, state.id)
  return redis.call("HINCRBY", versions, state.id, 1)
end

local function release(state, restore)
  if restore and reachable(state) then enqueue(state) else remove(state) end
end

local function depart(state)
  state.status, state.partner, state.peer = "departed", nil, nil
  save(state)
end

local function expire(state)
  if state.status ~= "connecting" or state.deadline > now then return false end
  local peer = load(state.peer)
  release(state, state.acknowledged)
  release(peer, peer.acknowledged)
  return true
end
`;

export const start = transitions + `
local id, tab, expected, target, mode, searchId = unpack(ARGV)
if not subscribed(id, tab) then return "unavailable" end
if redis.call("HGET", presence .. "groups", id) ~= target .. ":" .. mode then return "selection-changed" end
local state = load(id)
if state then
  if state.status ~= "departed" or state.version ~= tonumber(expected) then return cjson.encode(state) end
  if state.tab ~= tab then return "not-controller" end
end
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
if state.status == "connecting" then
  if not expire(state) then release(load(state.peer), true) end
elseif not searching(state) and searchId then
  return "stale"
elseif state.status == "matched" then
  depart(load(state.peer))
end
return remove(state)
`;

export const leave = transitions + `
local id, tab, pairId = unpack(ARGV)
local state = load(id)
if not state or state.pairId ~= pairId then return "stale" end
if state.tab ~= tab then return "not-controller" end
if state.status == "matched" then depart(load(state.peer)) end
return remove(state)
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
