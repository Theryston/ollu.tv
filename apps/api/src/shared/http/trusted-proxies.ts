import { isIP } from "node:net";
import proxyAddress from "proxy-addr";

export function compileTrustedProxies(variable: string, value?: string) {
  const setting = value?.trim();
  const peers = setting ? setting.split(",").map((peer) => peer.trim()) : [];

  try {
    for (const peer of peers) {
      const [address = "", prefix, extra] = peer.split("/");
      const version = isIP(address);
      const maxPrefix = version === 4 ? 32 : 128;
      if (
        !version ||
        address.includes("%") ||
        extra !== undefined ||
        (prefix !== undefined &&
          (!/^\d+$/.test(prefix) || Number(prefix) > maxPrefix))
      ) {
        throw new Error();
      }
    }
    return proxyAddress.compile(peers);
  } catch {
    throw new Error(`${variable} must contain a comma-separated list of IP addresses or CIDRs.`);
  }
}
