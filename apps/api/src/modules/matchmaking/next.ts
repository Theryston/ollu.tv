import { searchTransitions } from "./search.js";

export const next = searchTransitions + `
local id, tab, pairId, searchId = unpack(ARGV)
local state = load(id)
if not state or not paired(state) or state.pairId ~= pairId then return "stale" end
if expire(state) then state = load(id) end
if not state or state.recoverUntil or state.pairId ~= pairId then return "stale" end
if state.tab ~= tab then return "not-controller" end
if not subscribed(id, tab) then return "unavailable" end
local conversationId = state.conversation and state.conversation.id or false
local origin = country(id)
if origin ~= "" then
  local rejection = admitSearch(unpack(ARGV, 5))
  if rejection then return rejection end
end
if paired(state) then depart(load(state.peer), "next") end
if origin == "" then
  remove(state)
  return {"unknown-origin", conversationId}
end
redis.call("HDEL", routes, id)
state.origin, state.startedAt, state.searchId = origin, now, searchId
state.pairId, state.partner, state.losses, state.conversation = nil, nil, nil, nil
enqueue(state)
return {cjson.encode(state), conversationId}
`;
