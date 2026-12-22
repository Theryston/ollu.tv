import { Controller, Get, Header, Req } from "@nestjs/common";
import { iso31661Alpha2ToAlpha3 } from "iso-3166";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { getIpinfoCountry } from "./ipinfo.js";
import { compileTrustedProxies } from "./trusted-proxies.js";

@Controller("country-room")
export class CountryRoomController {
  private readonly trustCloudflare = compileTrustedProxies("CLOUDFLARE_TRUSTED_PROXIES");
  private readonly ipinfoToken = process.env.IPINFO_TOKEN?.trim();

  @Get("suggestion")
  @Header("Cache-Control", "private, no-store")
  async suggest(@Req() request: IncomingMessage & { readonly ip?: string }) {
    const country = await this.resolveCountry(request);
    return { countryRoom: country?.toUpperCase() === "US" ? "US" : "BR" };
  }

  private async resolveCountry(request: IncomingMessage & { readonly ip?: string }) {
    const peer = request.socket.remoteAddress;
    const trustedCloudflare = peer && this.trustCloudflare(peer, 0);
    const header = trustedCloudflare ? request.headers["cf-ipcountry"] : undefined;
    const cloudflareCountry = typeof header === "string" && /^[a-z]{2}$/i.test(header)
      ? header.toUpperCase()
      : undefined;

    if (cloudflareCountry && Object.hasOwn(iso31661Alpha2ToAlpha3, cloudflareCountry)) {
      return cloudflareCountry;
    }

    const connectingIp = trustedCloudflare ? request.headers["cf-connecting-ip"] : undefined;
    const visitorIp = typeof connectingIp === "string" && isIP(connectingIp) && !connectingIp.includes("%")
      ? connectingIp
      : request.ip ?? peer;
    if (visitorIp && this.ipinfoToken) {
      return getIpinfoCountry(visitorIp, this.ipinfoToken);
    }
  }
}
