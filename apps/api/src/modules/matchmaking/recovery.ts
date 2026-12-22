import { transitions } from "./search.js";

export const disconnect = transitions + `
local id, tab = unpack(ARGV)
local state = load(id)
if not state or state.tab ~= tab or state.recoverUntil then return end
lost(state, math.min(now, leaseEnd(state)))
`;

export const resume = transitions + `
local id, tab, resumeId, nextId = unpack(ARGV)
local state = load(id)
if not state or state.resumeId ~= resumeId or state.tab == tab then return "stale" end
if not subscribed(id, tab) then return "unavailable" end
-- A fast reconnect can precede detection of a stopped worker or a lost transport.
if expire(state) then state = load(id) end
if not state or (state.recoverUntil and state.recoverUntil <= now) then return "stale" end
if searching(state) or state.status == "connecting" then lost(state, now) end
takeControl(state, tab, nextId)
return cjson.encode(state)
`;
