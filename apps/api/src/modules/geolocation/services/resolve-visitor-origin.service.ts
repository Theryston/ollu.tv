import { Injectable } from "@nestjs/common";
import { originRegionSchema, visitorOriginSchema, type VisitorOrigin } from "@ollu/contracts";
import { parseCookie } from "cookie";
import { iso31661Alpha2ToAlpha3 } from "iso-3166";
import type { IncomingMessage } from "node:http";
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
  if (value === "sao-paulo") {
    return { precision: "city", country: "BR", city: "São Paulo", latitude: -23.55, longitude: -46.63, simulated: true };
  }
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

function cityHeader(value: string | string[] | undefined) {
  if (typeof value !== "string") return;
  try {
    return decodeURIComponent(value);
  } catch {
    return;
  }
}

function cityEstimate(
  country: string, city: unknown, latitude: unknown, longitude: unknown, regionCode?: unknown,
): VisitorOrigin {
  const region = originRegionSchema.safeParse(typeof regionCode === "string" ? regionCode.toUpperCase() : undefined);
  const estimate = visitorOriginSchema.safeParse({
    precision: "city",
    country,
    city,
    ...(region.success && { region: region.data }),
    latitude: coordinate(latitude),
    longitude: coordinate(longitude),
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

async function localNetworkOrigin(): Promise<VisitorOrigin> {
  try {
    const response = await fetch("https://get.geojs.io/v1/ip/geo.json", {
      redirect: "error", signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { precision: "unknown" };
    }
    const result: Record<string, unknown> = await response.json();
    const country = countryCode(result.country_code);
    if (country) return cityEstimate(country, result.city, result.latitude, result.longitude);
  } catch {
    // Local development works offline, without inventing an origin.
  }
  return { precision: "unknown" };
}

@Injectable()
export class ResolveVisitorOriginService {
  private local?: { expires: number; estimate: Promise<VisitorOrigin> };

  constructor(private readonly config: AppConfig) {}

  async execute(request: IncomingMessage): Promise<VisitorOrigin> {
    const peer = request.socket.remoteAddress;
    const { headers } = request;
    if (peer === "127.0.0.1" || peer === "::1") {
      if (this.config.localGeoJS) {
        // The room suggestion and socket can share a single local network lookup.
        if (!this.local || this.local.expires <= Date.now()) {
          this.local = { expires: Date.now() + 60_000, estimate: localNetworkOrigin() };
        }
        return this.local.estimate;
      }
      if (this.config.localTestOrigins) {
        const override = localTestOrigin(parseCookie(headers.cookie ?? "")["ollu.origin"]);
        if (override) return override;
      }
    }
    const trusted = peer && this.config.trustCloudflare(peer, 0);
    const country = trusted && countryCode(headers["cf-ipcountry"]);
    if (country) {
      return cityEstimate(country, cityHeader(headers["cf-ipcity"]), headers["cf-iplatitude"],
        headers["cf-iplongitude"], headers["cf-region-code"]);
    }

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
