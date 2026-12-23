import ipAddress from "ipaddr.js";
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import proxyAddress from "proxy-addr";
import type { AppConfig } from "../../config/config.module.js";

export function counter(config: AppConfig, operation: keyof AppConfig["limits"], request: IncomingMessage) {
  const peer = request.socket.remoteAddress;
  const connecting = peer && config.trustCloudflare(peer, 0) && request.headers["cf-connecting-ip"];
  const address = typeof connecting === "string" && isIP(connecting) && !connecting.includes("%")
    ? connecting : proxyAddress(request, config.trustProxy);
  const ip = isIP(address) && !address.includes("%") ? address : peer;
  if (!ip) throw new Error("Missing peer address.");
  const key = createHash("sha256").update(ipAddress.process(ip).toString()).digest("hex");
  const { count, seconds } = config.limits[operation];
  return [`${config.presenceNamespace}:limit:${operation}:${key}`, count, seconds] as const;
}

// Embed in the Search transition so invalid commands and retries never spend a start.
export const counterScript = `
local function retryAfter(key, limit, seconds, checkOnly)
  if tonumber(redis.call("GET", key) or "0") >= tonumber(limit) then
    return math.max(1, math.ceil(redis.call("PTTL", key) / 1000))
  end
  if not checkOnly and redis.call("INCR", key) == 1 then
    redis.call("EXPIRE", key, seconds)
  end
  return 0
end
`;
