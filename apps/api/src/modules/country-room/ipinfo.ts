import { isIP } from "node:net";
import ipAddress from "ipaddr.js";

const ipv6GlobalUnicast = ipAddress.IPv6.parse("2000::");

export async function getIpinfoCountry(address: string, token: string) {
  if (!isIP(address) || address.includes("%")) return undefined;

  const ip = ipAddress.process(address);
  if (ip.range() !== "unicast") return undefined;
  if (ip instanceof ipAddress.IPv6 && !ip.match(ipv6GlobalUnicast, 3)) return undefined;

  try {
    const response = await fetch(`https://api.ipinfo.io/lite/${encodeURIComponent(ip.toString())}`, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(1_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return undefined;
    }

    const result: { country_code?: unknown } | null = await response.json();
    return typeof result?.country_code === "string" ? result.country_code : undefined;
  } catch {
    return undefined;
  }
}
