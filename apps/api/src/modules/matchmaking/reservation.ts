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
  -- A fresh arrival after the access read has its own pending evaluation.
  if access[state.id] == nil then return false end
  if access[state.id] and reachable(state) then return true end
  remove(state)
  return false
end

local function choose(state)
  local pool = reciprocal(state)
  local offset = 0
  while true do
    local ids = redis.call("ZRANGE", pool, offset, offset + 1)
    if #ids == 0 then return end
    for _, id in ipairs(ids) do
      if id == state.id or access[id] == nil then
        offset = offset + 1
      else
        local other = load(id)
        if not other or other.status ~= "searching" then
          redis.call("ZREM", pool, id)
        elseif eligible(other) then
          return other
        end
      end
    end
  end
end

local function connect(state, peer, attemptId)
  redis.call("ZREM", waiting(state), state.id)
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
    local other = choose(state)
    if other then
      connect(state, other, ARGV[i + 2])
      connect(other, state, ARGV[i + 3])
    end
  end
end
`;
