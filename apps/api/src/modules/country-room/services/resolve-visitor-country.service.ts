import { Injectable } from "@nestjs/common";
import { iso31661Alpha2ToAlpha3 } from "iso-3166";
import type { IncomingHttpHeaders } from "node:http";
import { isIP } from "node:net";
import { AppConfig } from "../../../config/config.module.js";
import { getIpinfoCountry } from "../ipinfo.js";

export type ClientNetwork = {
  readonly headers: IncomingHttpHeaders;
  readonly peerIp?: string;
  readonly clientIp?: string;
};

@Injectable()
export class ResolveVisitorCountryService {
  constructor(private readonly config: AppConfig) {}

  async execute({ headers, peerIp, clientIp }: ClientNetwork): Promise<string | undefined> {
    const trustedCloudflare = peerIp && this.config.trustCloudflare(peerIp, 0);
    const header = trustedCloudflare ? headers["cf-ipcountry"] : undefined;
    const cloudflareCountry = typeof header === "string" && /^[a-z]{2}$/i.test(header)
      ? header.toUpperCase()
      : undefined;

    if (cloudflareCountry && Object.hasOwn(iso31661Alpha2ToAlpha3, cloudflareCountry)) {
      return cloudflareCountry;
    }

    const connectingIp = trustedCloudflare ? headers["cf-connecting-ip"] : undefined;
    const visitorIp = typeof connectingIp === "string" && isIP(connectingIp) && !connectingIp.includes("%")
      ? connectingIp
      : clientIp ?? peerIp;
    if (visitorIp && this.config.ipinfoToken) {
      return getIpinfoCountry(visitorIp, this.config.ipinfoToken);
    }
  }
}
