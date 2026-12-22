import { transitions } from "./search.js";

// Execute within the presence update. Even a brief switch away and back must
// invalidate old attempts before another worker can acknowledge either side.
export const membership = transitions + `
local function stopParticipation(id, revoked)
  local state = load(id)
  if not state or (state.pairId and not revoked) then return end
  if state.status == "connecting" then release(load(state.peer), true) end
  if paired(state) then depart(load(state.peer)) end
  remove(state)
  if not revoked then redis.call("SADD", prefix .. "interruptions", id) end
end
`;
