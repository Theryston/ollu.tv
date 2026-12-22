// Stored per identity across all Modes. A repeated encounter consumes another slot.
export const remember = `
local function remember(id, peer, age)
  local key = prefix .. "recent:" .. id
  redis.call("LPUSH", key, cjson.encode({peer, now - age}))
  redis.call("LTRIM", key, 0, 9)
  redis.call("PEXPIRE", key, 86400000 - age)
end
`;

export const recentPartners = `
local histories = {}
local function history(id)
  if not histories[id] then
    local meetings = {}
    for _, entry in ipairs(redis.call("LRANGE", prefix .. "recent:" .. id, 0, 9)) do
      local peer, met = unpack(cjson.decode(entry))
      if met <= now - 86400000 then break end
      if not meetings[peer] then meetings[peer] = met end
    end
    histories[id] = meetings
  end
  return histories[id]
end

local function recent(id, peer)
  return history(id)[peer] or history(peer)[id]
end

local function waitForNew(state, deadline)
  if state.status ~= "waiting-for-new" then
    state.status = "waiting-for-new"
    redis.call("SADD", waiting(state) .. ":repeats", state.id)
    save(state)
  end
  redis.call("ZADD", due, "LT", deadline, state.id)
end
`;
