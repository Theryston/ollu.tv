import { Injectable } from "@nestjs/common";
import { visitorOriginSchema, type VisitorOrigin } from "@ollu/contracts";
import { parseCookie } from "cookie";
import { iso31661Alpha2ToAlpha3 } from "iso-3166";
import type { IncomingHttpHeaders, IncomingMessage } from "node:http";
import { isIP } from "node:net";
import proxyAddress from "proxy-addr";
import { AppConfig } from "../../../config/config.module.js";
import { getIpinfoCountry } from "../ipinfo.js";

function countryCode(value: unknown) {
  if (typeof value !== "string" || !/^[a-z]{2}$/i.test(value)) return;
  const code = value.toUpperCase();
  if (Object.hasOwn(iso31661Alpha2ToAlpha3, code)) return code;
}

function coordinate(value: unknown) {
  if (typeof value === "string" && /^[-+]?\d+(?:\.\d+)?$/.test(value)) return Number(value);
}

function localTestOrigin(value: string | undefined): VisitorOrigin | undefined {
  if (value === "salvador") {
    return { precision: "city", country: "BR", city: "Salvador", latitude: -12.97, longitude: -38.5, simulated: true };
  }
  if (value === "new-york") {
    return { precision: "city", country: "US", city: "New York", latitude: 40.71, longitude: -74.01, simulated: true };
  }
  if (value === "unknown") return { precision: "unknown" };
  const country = countryCode(value);
  if (country) return { precision: "country", country };
}

function cloudflareOrigin(headers: IncomingHttpHeaders, country: string): VisitorOrigin {
  const estimate = visitorOriginSchema.safeParse({
    precision: "city",
    country,
    city: headers["cf-ipcity"],
    latitude: coordinate(headers["cf-iplatitude"]),
    longitude: coordinate(headers["cf-iplongitude"]),
  });
  if (!estimate.success || estimate.data.precision !== "city") {
    return { precision: "country", country };
  }
  return {
    ...estimate.data,
    latitude: Number(estimate.data.latitude.toFixed(2)),
    longitude: Number(estimate.data.longitude.toFixed(2)),
  };
}

@Injectable()
export class ResolveVisitorOriginService {
  constructor(private readonly config: AppConfig) {}

  async execute(request: IncomingMessage): Promise<VisitorOrigin> {
    const peer = request.socket.remoteAddress;
    const { headers } = request;
    if (this.config.localTestOrigins && (peer === "127.0.0.1" || peer === "::1")) {
      const cookie = parseCookie(headers.cookie ?? "")["ollu.origin"];
      const override = localTestOrigin(cookie ?? this.config.localTestCity);
      if (override) return override;
    }
    const trusted = peer && this.config.trustCloudflare(peer, 0);
    const country = trusted && countryCode(headers["cf-ipcountry"]);
    if (country) return cloudflareOrigin(headers, country);

    // Engine.IO upgrade requests bypass Express. Use the same trusted proxy
    // chain for these connections as for the Country Room suggestion.
    if (this.config.ipinfoToken) {
      const connectingIp = trusted ? headers["cf-connecting-ip"] : undefined;
      const visitorIp = typeof connectingIp === "string" && isIP(connectingIp) && !connectingIp.includes("%")
        ? connectingIp
        : proxyAddress(request, this.config.trustProxy);
      const fallback = countryCode(await getIpinfoCountry(visitorIp, this.config.ipinfoToken));
      if (fallback) return { precision: "country", country: fallback };
    }
    return { precision: "unknown" };
  }
}
