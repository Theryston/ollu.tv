import { Module } from "@nestjs/common";
import { ResolveVisitorOriginService } from "./services/resolve-visitor-origin.service.js";

@Module({
  providers: [ResolveVisitorOriginService],
  exports: [ResolveVisitorOriginService],
})
export class GeolocationModule {}
