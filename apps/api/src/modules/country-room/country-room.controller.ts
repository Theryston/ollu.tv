import { Controller, Get, Header, Req } from "@nestjs/common";
import type { CountryRoomSuggestion } from "@ollu/contracts";
import type { IncomingMessage } from "node:http";
import { SuggestCountryRoomService } from "./services/suggest-country-room.service.js";

@Controller("country-room")
export class CountryRoomController {
  constructor(private readonly suggestCountryRoom: SuggestCountryRoomService) {}

  @Get("suggestion")
  @Header("Cache-Control", "private, no-store")
  async suggest(
    @Req() request: IncomingMessage & { readonly ip?: string },
  ): Promise<CountryRoomSuggestion> {
    const countryRoom = await this.suggestCountryRoom.execute({
      headers: request.headers,
      peerIp: request.socket.remoteAddress,
      clientIp: request.ip,
    });
    return { countryRoom };
  }
}
