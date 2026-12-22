import { Injectable } from "@nestjs/common";
import type { CountryRoom } from "@ollu/contracts";
import {
  ResolveVisitorCountryService,
  type ClientNetwork,
} from "./resolve-visitor-country.service.js";

@Injectable()
export class SuggestCountryRoomService {
  constructor(private readonly resolveVisitorCountry: ResolveVisitorCountryService) {}

  async execute(network: ClientNetwork): Promise<CountryRoom> {
    const country = await this.resolveVisitorCountry.execute(network);
    return country?.toUpperCase() === "US" ? "US" : "BR";
  }
}
