import { transitions } from "./search.js";

export const transfer = transitions + `
local id, tab, expected, actionId, attemptId = unpack(ARGV)
local state = load(id)
if not state or state.version ~= tonumber(expected) or state.tab == tab then return "stale" end
if not subscribed(id, tab) then return "unavailable" end
if expire(state) then return "stale" end
state.tab = tab
-- Rotate only this Guest's command token, even when taking control back.
-- Keep the original queue entry or linked pair and the peer's token intact.
if state.pairId then state.pairId = actionId else state.searchId = actionId end
if state.status == "connecting" then
  -- Require a new reply within the same five-second deadline.
  state.acknowledged, state.attemptId = nil, attemptId
end
save(state)
return cjson.encode(state)
`;
