import { transitions } from "./search.js";
import { remember } from "./recent-partners.js";

export const peerController = transitions + `
local id, tab, pairId, conversationId, peerId = unpack(ARGV)
local function active(state)
  return state and state.status == "matched" and not state.recoverUntil and leaseEnd(state) > now
    and subscribed(state.id, state.tab) and state.conversation and state.conversation.id == conversationId
end
local state, peer = load(id), load(peerId)
if active(state) and state.tab == tab and state.pairId == pairId and state.peer == peerId
  and active(peer) and peer.peer == id then return {peer.tab, peer.pairId} end
`;

export const acknowledge = transitions + remember + `
local function location(state)
  local origin = redis.call("HGET", presence .. "origins", state.id)
  local group = state.group.countryRoom .. ":" .. state.group.mode
  local marker = redis.call("HGET", presence .. "markers", group .. ":" .. origin)
  local point = marker and cjson.decode(marker) or {}
  point.country = state.origin
  return point
end

local function confirm(state, peer, pairId, age, origin, destination)
  remember(state.id, peer.id, age)
  state.status, state.pairId = "matched", pairId
  state.partner = {
    country = destination.country, city = destination.city, region = destination.region, simulated = peer.simulated
  }
  -- Freeze only the two public Presence markers before the live ranking is capped.
  local route = {origin = origin}
  if destination.city then route.destination = destination end
  redis.call("HSET", routes, state.id, cjson.encode(route))
  state.attemptId, state.acknowledged, state.deadline = nil, nil, nil
  redis.call("ZREM", due, state.id)
  save(state)
end

local id, tab, attemptId, other, allowed, peerAllowed, pairId, peerPairId, age, conversationId = unpack(ARGV)
local state, peer = load(id), load(other)
if not state or state.status ~= "connecting" or state.attemptId ~= attemptId or state.peer ~= other
  or not peer or peer.status ~= "connecting" or peer.peer ~= id then return "stale" end
if state.tab ~= tab then return "not-controller" end
if expire(state) then return "stale" end
if allowed ~= "1" or peerAllowed ~= "1" or not reachable(state) or not reachable(peer)
  or tonumber(ARGV[11]) > now then
  release(state, allowed == "1")
  release(peer, peerAllowed == "1")
  return "stale"
end

if peer.acknowledged then
  local origin, destination = location(state), location(peer)
  if not state.simulated and not peer.simulated then
    state.conversation = {
      id = conversationId, firstGuestId = id, secondGuestId = peer.id, mode = state.group.mode, startedAt = now,
      firstLocation = {country = origin.country, city = origin.city},
      secondLocation = {country = destination.country, city = destination.city}
    }
    peer.conversation = state.conversation
    recordConversation(state)
  end
  confirm(state, peer, pairId, age, origin, destination)
  confirm(peer, state, peerPairId, age, destination, origin)
elseif not state.acknowledged then
  -- The first reply is private. Publish a new version only for a visible change.
  state.acknowledged = true
  redis.call("HSET", states, id, cjson.encode(state))
end
return cjson.encode(state)
`;
