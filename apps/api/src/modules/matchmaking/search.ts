import { recordSignal } from "../signals/signals.repository.js";
import { counterScript } from "../rate-limits/counter.js";
import { matchRecoveryMs } from "@ollu/contracts";

// All transitions run in Redis. Presence and matchmaking use the same server clock.
export const transitions = `
local prefix, presence = unpack(KEYS)
local routes = prefix .. "routes"
local states, versions = prefix .. "states", prefix .. "versions"
local due, controllers = prefix .. "due", prefix .. "controllers"
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)

local function version(id)
  return tonumber(redis.call("HGET", versions, id) or "0")
end

local function load(id)
  local value = redis.call("HGET", states, id)
  if value then return cjson.decode(value) end
end

local function save(state)
  state.version = redis.call("HINCRBY", versions, state.id, 1)
  redis.call("HSET", states, state.id, cjson.encode(state))
end

local function waiting(state)
  return prefix .. "waiting:" .. state.origin .. ":" .. state.group.countryRoom .. ":" .. state.group.mode
end

local function reciprocal(state)
  return prefix .. "waiting:" .. state.group.countryRoom .. ":" .. state.origin .. ":" .. state.group.mode
end

local function searching(state)
  return state.status == "searching" or state.status == "waiting-for-new"
end

local function paired(state)
  return state.status == "matched" or state.status == "reconnecting"
end

local function unqueue(state)
  local pool = waiting(state)
  redis.call("ZREM", pool, state.id)
  redis.call("ZREM", pool .. ":priority", state.id)
  if redis.call("SREM", pool .. ":repeats", state.id) == 1 then
    for _, id in ipairs(redis.call("SMEMBERS", reciprocal(state) .. ":repeats")) do
      redis.call("ZADD", due, now, id)
    end
  end
end

local function available(state)
  local pool = waiting(state)
  redis.call("ZADD", pool, state.startedAt, state.id)
  if state.losses == 2 then redis.call("ZADD", pool .. ":priority", state.startedAt, state.id) end
end

local function enqueue(state)
  state.status = "searching"
  state.availableAt = now
  state.peer, state.attemptId, state.deadline, state.acknowledged = nil, nil, nil, nil
  redis.call("ZADD", due, now, state.id)
  save(state)
end

local function subscribed(id, tab)
  return tonumber(redis.call("ZSCORE", presence .. "tabs:" .. id, tab) or "0") > now
end

local function country(id)
  return string.sub(redis.call("HGET", presence .. "origins", id) or "", 1, 2)
end

-- An accepted presence tab alone cannot establish a responsive controller.
local function leaseEnd(state)
  return tonumber(redis.call("ZSCORE", controllers, state.id) or "0")
end

local function renew(state)
  redis.call("ZADD", controllers, now + 3000, state.id)
end

local function reachable(state)
  return not state.recoverUntil and leaseEnd(state) > now and subscribed(state.id, state.tab)
    and country(state.id) == state.origin
end

local function remove(state)
  redis.call("HDEL", routes, state.id)
  unqueue(state)
  redis.call("ZREM", due, state.id)
  redis.call("ZREM", controllers, state.id)
  redis.call("HDEL", states, state.id)
  local revision = redis.call("HINCRBY", versions, state.id, 1)
  -- The last presence tab and queue grace may expire in either order.
  if redis.call("HEXISTS", presence .. "groups", state.id) == 0 then
    redis.call("HDEL", versions, state.id)
  end
  return revision
end

local function suspend(state, since)
  unqueue(state)
  redis.call("ZREM", due, state.id)
  state.peer, state.attemptId, state.acknowledged, state.deadline = nil, nil, nil, nil
  state.status, state.recoverUntil = "suspended", since + 30000
  redis.call("ZADD", controllers, state.recoverUntil, state.id)
  save(state)
end

local function takeControl(state, tab, resumeId)
  state.tab, state.resumeId, state.recoverUntil = tab, resumeId, nil
  renew(state)
  if state.status == "suspended" then return enqueue(state) end
  if state.status == "reconnecting" then
    local peer = load(state.peer)
    if not peer.recoverUntil and leaseEnd(peer) > now then
      state.status, peer.status = "matched", "matched"
      save(peer)
    end
  end
  save(state)
end

local function release(state, restore)
  if state.simulated and (not restore or not reachable(state)) then return remove(state) end
  if not restore then
    -- Reservation or acknowledgment caught a denial before the access sweep.
    -- Leave the identity due for revocation even after removing this attempt.
    redis.call("SADD", prefix .. "denied", state.id)
    redis.call("EXPIRE", prefix .. "denied", 30)
    remove(state)
  elseif country(state.id) ~= state.origin then remove(state)
  elseif reachable(state) then enqueue(state)
  else suspend(state, math.min(now, leaseEnd(state))) end
end

-- Keep the complete transition until PostgreSQL acknowledges it. A final
-- snapshot may replace an uncommitted start on a different worker.
local function recordConversation(state, reason)
  local conversation = state.conversation
  if not conversation then return end
  if reason then
    conversation.endedAt, conversation.endReason = math.max(now, conversation.startedAt), reason
  end
  redis.call("HSET", prefix .. "history", conversation.id, cjson.encode(conversation))
end

local function depart(state, reason)
  recordConversation(state, reason)
  redis.call("HDEL", routes, state.id)
  -- A queued local visitor stays available for the lifetime of its owner.
  if state.simulated then
    if not reachable(state) then return remove(state) end
    state.pairId, state.partner, state.losses, state.startedAt = nil, nil, nil, now
    return enqueue(state)
  end
  state.status, state.partner, state.peer, state.conversation = "departed", nil, nil, nil
  save(state)
end

local function stopParticipation(id, revoked)
  local state = load(id)
  if not state or (state.pairId and not revoked) then return end
  if state.status == "connecting" then release(load(state.peer), true) end
  if paired(state) then depart(load(state.peer), "access-lost") end
  remove(state)
  if not revoked then redis.call("SADD", prefix .. "interruptions", id) end
end

local function lost(state, since)
  if state.status == "connecting" then release(load(state.peer), true) end
  if not state.pairId then return suspend(state, since) end
  if paired(state) then
    local peer = load(state.peer)
    if peer.status == "matched" then
      peer.status = "reconnecting"
      save(peer)
    end
    state.status = "reconnecting"
  end
  state.recoverUntil = since + ${matchRecoveryMs}
  redis.call("ZADD", controllers, state.recoverUntil, state.id)
  save(state)
end

local function expireController(state)
  local deadline = leaseEnd(state)
  if deadline > now then return false end
  if state.simulated then
    stopParticipation(state.id, true)
    return true
  end
  if not state.recoverUntil then lost(state, deadline) end
  -- Measure grace from the missed lease even when every worker was stopped.
  if state.recoverUntil <= now then
    if paired(state) then depart(load(state.peer), "expired") end
    remove(state)
  end
  return true
end

local function expire(state)
  if expireController(state) then return true end
  if paired(state) then return expireController(load(state.peer)) end
  if state.status ~= "connecting" then return false end
  local peer = load(state.peer)
  if expireController(peer) then return true end
  local attemptEnd = state.deadline
  if attemptEnd > now then return false end
  for _, participant in ipairs({state, peer}) do
    if participant.acknowledged then release(participant, true)
    else suspend(participant, attemptEnd) end
  end
  return true
end

-- A peer's expiry can restore this Search or leave this Match reconnecting.
-- Check ownership and the command token against the resulting state.
local function current(id)
  local state = load(id)
  if state and expire(state) then return load(id) end
  return state
end
`;

export const searchTransitions = transitions + counterScript + recordSignal + `
local function admitSearch(key, limit, seconds, signalKey, signal)
  local retry = retryAfter(key, limit, seconds)
  if retry > 0 then return {"rate-limited", retry} end
  observe(signalKey, signal)
end
`;

export const start = searchTransitions + `
local id, tab, expected, target, mode, searchId, resumeId = unpack(ARGV)
if not subscribed(id, tab) then return "unavailable" end
if redis.call("HGET", presence .. "groups", id) ~= target .. ":" .. mode then return "selection-changed" end
local state = load(id)
if state then
  if expire(state) then return "stale" end
  if state.status ~= "departed" or state.version ~= tonumber(expected) then return cjson.encode(state) end
  if state.tab ~= tab or state.recoverUntil then return "not-controller" end
end
if version(id) ~= tonumber(expected) then return "stale" end
local origin = country(id)
if origin == "" then
  -- Return a departed Guest to the entry form where Try again is available.
  if state then remove(state) end
  return "unknown-origin"
end
local rejection = admitSearch(unpack(ARGV, 8))
if rejection then return rejection end
state = {
  id = id, tab = tab, origin = origin, group = {countryRoom = target, mode = mode},
  startedAt = now, searchId = searchId, resumeId = resumeId
}
redis.call("SREM", prefix .. "interruptions", id)
renew(state)
enqueue(state)
return cjson.encode(state)
`;

export const cancel = transitions + `
local id, tab, searchId, resumeId = unpack(ARGV)
local state = current(id)
if not state or state.pairId or state.searchId ~= searchId then return "stale" end
if state.tab ~= tab or state.recoverUntil then
  -- A returning controller can cancel without first becoming eligible again.
  if resumeId ~= state.resumeId or not subscribed(id, tab) then return "not-controller" end
end
if state.status == "connecting" then release(load(state.peer), true) end
return remove(state)
`;

export const leave = transitions + `
local id, tab, pairId = unpack(ARGV)
local state = current(id)
if not state or state.pairId ~= pairId or state.recoverUntil then return "stale" end
if state.tab ~= tab then return "not-controller" end
if paired(state) then depart(load(state.peer), "leave") end
return {remove(state), state.conversation and state.conversation.id or false}
`;

// Skip unchanged views even if other people have joined the same waiting set.
export const changes = transitions + `
local updated = {}
for i = 1, #ARGV, 3 do
  local id = ARGV[i]
  -- Coalesce probe replies with this worker's next snapshot read. A stale
  -- reply cannot renew a suspended controller or a replacement socket.
  if ARGV[i + 2] ~= "" then
    local state = load(id)
    if state and state.tab == ARGV[i + 2] and not state.recoverUntil and leaseEnd(state) > now then renew(state) end
  end
  local version = redis.call("HGET", versions, id) or "0"
  if version ~= ARGV[i + 1] then
    local state = redis.call("HGET", states, id)
    local conversation = state and cjson.decode(state).conversation
    -- Publish only after the Conversation has been durably created.
    if not conversation or redis.call("HEXISTS", prefix .. "history", conversation.id) == 0 then
      if not state and redis.call("SISMEMBER", prefix .. "interruptions", id) == 1 then state = "origin-changed" end
      table.insert(updated, {(i - 1) / 3, tonumber(version), state, now})
    end
  end
end
return updated
`;

// A retry may reach a different worker after the same Guests have met again.
export const endReported = transitions + `
local state = load(ARGV[1])
if state and paired(state) and state.conversation and state.conversation.id == ARGV[2] then
  depart(load(state.peer), "leave")
  remove(state)
end
`;
