import { Injectable } from "@nestjs/common";
import { countryRoomSchema, type CountryRoom } from "@ollu/contracts";
import type { IncomingMessage } from "node:http";
import { ResolveVisitorOriginService } from "../../geolocation/services/resolve-visitor-origin.service.js";

@Injectable()
export class SuggestCountryRoomService {
  constructor(private readonly resolveVisitorOrigin: ResolveVisitorOriginService) {}

  async execute(request: IncomingMessage): Promise<CountryRoom> {
    const origin = await this.resolveVisitorOrigin.execute(request);
    return origin.precision === "unknown" ? "BR" : countryRoomSchema.parse(origin.country);
  }
}
