import { transitions } from "./search.js";
import { remember } from "./recent-partners.js";

export const acknowledge = transitions + remember + `
local function location(state)
  local origin = redis.call("HGET", presence .. "origins", state.id)
  local group = state.group.countryRoom .. ":" .. state.group.mode
  local marker = redis.call("HGET", presence .. "markers", group .. ":" .. origin)
  local point = marker and cjson.decode(marker) or {}
  return {country = state.origin, city = point.city, region = point.region, simulated = state.simulated}
end

local function confirm(state, peer, pairId, age)
  remember(state.id, peer.id, age)
  state.status, state.pairId, state.partner = "matched", pairId, location(peer)
  state.attemptId, state.acknowledged, state.deadline = nil, nil, nil
  redis.call("ZREM", due, state.id)
  save(state)
end

local id, tab, attemptId, other, allowed, peerAllowed, pairId, peerPairId, age = unpack(ARGV)
local state, peer = load(id), load(other)
if not state or state.status ~= "connecting" or state.attemptId ~= attemptId or state.peer ~= other
  or not peer or peer.status ~= "connecting" or peer.peer ~= id then return "stale" end
if state.tab ~= tab then return "not-controller" end
if expire(state) then return "stale" end
if allowed ~= "1" or peerAllowed ~= "1" or not reachable(state) or not reachable(peer) then
  release(state, allowed == "1")
  release(peer, peerAllowed == "1")
  return "stale"
end

if peer.acknowledged then
  confirm(state, peer, pairId, age)
  confirm(peer, state, peerPairId, age)
elseif not state.acknowledged then
  -- The first reply is private. Publish a new version only for a visible change.
  state.acknowledged = true
  redis.call("HSET", states, id, cjson.encode(state))
end
return cjson.encode(state)
`;
