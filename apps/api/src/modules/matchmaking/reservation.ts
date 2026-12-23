import { transitions } from "./search.js";
import { recentHistoryMs, recentPartners } from "./recent-partners.js";

const repeatDelayMs = 15_000;

// Read each reciprocal pool once per batch. Leave work due until the atomic
// claim so a worker can stop at any point without losing an arrival.
export const pending = transitions + `
for _, id in ipairs(redis.call("ZRANGEBYSCORE", controllers, "-inf", now, "LIMIT", 0, 256)) do
  local state = load(id)
  if state then expire(state) end
end
local expired = redis.call("ZRANGEBYSCORE", due, "-inf", now, "LIMIT", 0, 256)
local arrivals, repeats, pools, ids = {}, {}, {}, {}
local function inspect(pool)
  if pools[pool] then return end
  pools[pool] = true
  for _, other in ipairs(redis.call("ZRANGE", pool, 0, -1)) do table.insert(ids, other) end
end

for _, id in ipairs(expired) do
  local state = load(id)
  if state and state.status == "connecting" then
    expire(state)
  elseif state then
    inspect(reciprocal(state))
    if state.status == "waiting-for-new" then
      inspect(waiting(state))
      table.insert(repeats, {id, state.version})
    else
      table.insert(arrivals, {id, state.version})
    end
  end
end
-- Consider newcomers before a restriction that expired in the same batch.
for _, repeatEntry in ipairs(repeats) do table.insert(arrivals, repeatEntry) end
return {arrivals, ids, redis.call("HRANDFIELD", prefix .. "history", 64)}
`;

export const reserve = transitions + recentPartners + `
local access, exclusions = cjson.decode(ARGV[1]), cjson.decode(ARGV[3])
-- Give each batch a fresh seed so restarting Redis cannot replay the same draws.
math.randomseed(tonumber(ARGV[2]))

local function eligible(state)
  if access[state.id] == nil then return false end
  if access[state.id] and reachable(state) then return true end
  release(state, access[state.id])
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
  if not other or not searching(other) or waiting(other) ~= pool then
    redis.call("ZREM", pool, id)
    redis.call("ZREM", pool .. ":priority", id)
  elseif not (state.simulated and other.simulated) and eligible(other) then
    local key = state.id < id and state.id .. ":" .. id or id .. ":" .. state.id
    local untilTime = exclusions[key]
    if not untilTime or untilTime <= now then return other end
    redis.call("ZADD", due, "LT", untilTime, state.id)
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

-- Either side may reach the shared deadline first. Check the peer's options
-- before committing so worker ordering cannot override the older encounter.
local function prefersAnother(peer, state, met)
  local pool = reciprocal(peer)
  for _, id in ipairs(redis.call("ZRANGE", pool, 0, -1)) do
    if id ~= state.id and id ~= peer.id then
      if access[id] == nil then return true end
      local other = candidate(peer, pool, id)
      if other then
        local last = recent(peer.id, id)
        if not last or (last < met and other.availableAt + ${repeatDelayMs} <= now) then return true end
      end
    end
  end
  return false
end

local function choose(state)
  local pool = reciprocal(state)
  -- Drain a promoted cohort in order without rereading it for every arrival.
  local priority, offset = pool .. ":priority", 0
  while true do
    local id = redis.call("ZRANGE", priority, offset, offset)[1]
    if not id then break end
    local other = candidate(state, pool, id)
    if other and not recent(state.id, id) then return other end
    if redis.call("ZSCORE", priority, id) then offset = offset + 1 end
  end
  local group, repeats = {}, {}
  for _, id in ipairs(redis.call("ZRANGE", pool, 0, -1)) do
    local other = candidate(state, pool, id)
    if other and recent(state.id, id) then
      table.insert(repeats, other)
    elseif other then
      if group[1] and other.startedAt > group[1].startedAt + 2000 then break end
      table.insert(group, other)
    end
  end
  if #group > 0 then return draw(pool, group) end
  if #repeats == 0 and state.status == "waiting-for-new" then
    state.status = "searching"
    redis.call("SREM", waiting(state) .. ":repeats", state.id)
    save(state)
  end
  local oldest, partner
  for _, other in ipairs(repeats) do
    local deadline = math.max(state.availableAt, other.availableAt) + ${repeatDelayMs}
    local met = recent(state.id, other.id)
    if deadline <= now and not prefersAnother(other, state, met) then
      if not oldest or met < oldest then oldest, partner = met, other end
    else
      local wake = math.min(deadline, met + ${recentHistoryMs})
      waitForNew(state, wake)
      waitForNew(other, wake)
    end
  end
  return partner
end

local function connect(state, peer, attemptId)
  -- A fresh option interrupts a continuous repeat wait, including for
  -- Guests who did not win that option. Keep their original queue position.
  local pool = reciprocal(state)
  for _, id in ipairs(redis.call("SMEMBERS", pool .. ":repeats")) do
    if id ~= peer.id and not recent(state.id, id) then
      local other = candidate(state, pool, id)
      if other then
        other.availableAt = now
        redis.call("HSET", states, id, cjson.encode(other))
      end
    end
  end
  unqueue(state)
  state.deadline = now + 5000
  redis.call("ZADD", due, state.deadline, state.id)
  state.status, state.peer, state.attemptId = "connecting", peer.id, attemptId
  if state.simulated then state.acknowledged = true end
  save(state)
end

for i = 4, #ARGV, 4 do
  local id = ARGV[i]
  local state = load(id)
  if state and searching(state) and state.version == tonumber(ARGV[i + 1])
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
