import { transitions } from "./search.js";

// Execute within the presence update. Even a brief switch away and back must
// invalidate old attempts before another worker can acknowledge either side.
export const membership = transitions + `
-- Local visitors enter the queue atomically with their server-issued presence lease.
local function enqueueSimulation(id, tab, group)
  enqueue({
    id = id, tab = tab, origin = country(id), startedAt = now, simulated = true,
    group = {countryRoom = string.sub(group, 1, 2), mode = string.sub(group, 4)}
  })
end

local function renewSimulation(id, deadline)
  -- No probe or reconnect grace for visitors owned by a development socket.
  if redis.call("HEXISTS", states, id) == 1 then
    redis.call("ZADD", controllers, deadline, id)
  end
end
`;
