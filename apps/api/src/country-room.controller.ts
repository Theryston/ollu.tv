import { Controller, Get, Header } from "@nestjs/common";

@Controller("country-room")
export class CountryRoomController {
  @Get("suggestion")
  @Header("Cache-Control", "private, no-store")
  suggest() {
    return { countryRoom: "BR" } as const;
  }
}
