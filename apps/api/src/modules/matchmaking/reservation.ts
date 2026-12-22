import { transitions } from "./search.js";

const candidates = transitions + `
local function reciprocal(state)
  return prefix .. "waiting:" .. state.group.countryRoom .. ":" .. state.origin .. ":" .. state.group.mode
end
`;

// Read each reciprocal pool once per batch. Leave work due until the atomic
// claim so a worker can stop at any point without losing an arrival.
export const pending = candidates + `
local expired = redis.call("ZRANGEBYSCORE", due, "-inf", now, "LIMIT", 0, 256)
local arrivals, pools, ids = {}, {}, {}
for _, id in ipairs(expired) do
  local state = load(id)
  if state and state.status == "connecting" then
    expire(state)
  elseif state then
    table.insert(arrivals, {id, state.version})
    local pool = reciprocal(state)
    if not pools[pool] then
      pools[pool] = true
      for _, other in ipairs(redis.call("ZRANGE", pool, 0, -1)) do table.insert(ids, other) end
    end
  end
end
return {arrivals, ids}
`;

export const reserve = candidates + `
local access = cjson.decode(ARGV[1])

local function eligible(state)
  if access[state.id] == nil then return false end
  if access[state.id] and reachable(state) then return true end
  remove(state)
  return false
end

local function candidate(state, pool, id)
  if id == state.id then return end
  if access[id] == nil then
    -- Another worker admitted this candidate after the batch access read.
    redis.call("ZADD", due, now, state.id)
    return
  end
  local other = load(id)
  if not other or other.status ~= "searching" or waiting(other) ~= pool then
    redis.call("ZREM", pool, id)
    redis.call("ZREM", pool .. ":priority", id)
  elseif eligible(other) then
    return other
  end
end

local function draw(pool, group)
  if #group <= 1 then return group[1] end
  local winner = group[math.random(#group)]
  for _, other in ipairs(group) do
    if other ~= winner then
      other.losses = (other.losses or 0) + 1
      -- Losses belong to this search and never change its public view.
      redis.call("HSET", states, other.id, cjson.encode(other))
      if other.losses == 2 then redis.call("ZADD", pool .. ":priority", other.startedAt, other.id) end
    end
  end
  return winner
end

local function choose(state)
  local pool = reciprocal(state)
  -- Drain a promoted cohort in order without rereading it for every arrival.
  local priority, offset = pool .. ":priority", 0
  while true do
    local id = redis.call("ZRANGE", priority, offset, offset)[1]
    if not id then break end
    local other = candidate(state, pool, id)
    if other then return other end
    if redis.call("ZSCORE", priority, id) then offset = offset + 1 end
  end
  local group = {}
  for _, id in ipairs(redis.call("ZRANGE", pool, 0, -1)) do
    local other = candidate(state, pool, id)
    if other then
      if group[1] and other.startedAt > group[1].startedAt + 2000 then break end
      table.insert(group, other)
    end
  end
  return draw(pool, group)
end

local function connect(state, peer, attemptId)
  unqueue(state)
  state.deadline = now + 5000
  redis.call("ZADD", due, state.deadline, state.id)
  state.status, state.peer, state.attemptId = "connecting", peer.id, attemptId
  save(state)
end

for i = 2, #ARGV, 4 do
  local id = ARGV[i]
  local state = load(id)
  if state and state.status == "searching" and state.version == tonumber(ARGV[i + 1])
    and redis.call("ZREM", due, id) == 1 and eligible(state) then
    -- Admit in arrival order. Otherwise a newcomer can select a later arrival
    -- in the same batch before that arrival sees the existing priority queue.
    available(state)
    local other = choose(state)
    if other then
      connect(state, other, ARGV[i + 2])
      connect(other, state, ARGV[i + 3])
    end
  end
end
`;
