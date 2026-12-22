import { transitions } from "./search.js";

export const next = transitions + `
local id, tab, pairId, searchId = unpack(ARGV)
local state = load(id)
if not state or not paired(state) or state.pairId ~= pairId then return "stale" end
if expire(state) or state.recoverUntil then return "stale" end
if state.tab ~= tab then return "not-controller" end
if not subscribed(id, tab) then return "unavailable" end
depart(load(state.peer))
local origin = country(id)
if origin == "" then
  remove(state)
  return "unknown-origin"
end
state.origin, state.startedAt, state.searchId = origin, now, searchId
state.pairId, state.partner, state.losses = nil, nil, nil
enqueue(state)
return cjson.encode(state)
`;
