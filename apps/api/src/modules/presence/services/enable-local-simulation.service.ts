import { Injectable } from "@nestjs/common";
import type { VisitorOrigin } from "@ollu/contracts";
import { simulationCommandSchema, simulationLimit } from "@ollu/contracts/simulation";
import { randomUUID } from "node:crypto";
import { AppConfig } from "../../../config/config.module.js";
import { localTestOrigin } from "../../geolocation/services/resolve-visitor-origin.service.js";
import { CheckGuestAccessService } from "../../guests/services/check-guest-access.service.js";
import type { Visitor } from "../presence.gateway.js";
import { PresenceRepository } from "../presence.repository.js";

export type LocalSimulation = {
  original: VisitorOrigin;
  renew(): Promise<void>;
  clear(): Promise<void>;
};

@Injectable()
export class EnableLocalSimulationService {
  constructor(
    private readonly config: AppConfig,
    private readonly presence: PresenceRepository,
    private readonly checkAccess: CheckGuestAccessService,
  ) {}

  execute(socket: Visitor, forbid: () => Promise<void>): LocalSimulation | undefined {
    if (!this.config.localSimulation) return;
    const { headers, socket: { remoteAddress } } = socket.request;
    if (remoteAddress !== "127.0.0.1" && remoteAddress !== "::1") return;
    if (!headers.origin || !this.config.webOrigins.includes(headers.origin)) return;
    if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(headers.origin).hostname)) return;
    if (Object.keys(headers).some((key) => key === "forwarded" || key.startsWith("x-forwarded-") ||
      key === "x-real-ip" || key === "cf-connecting-ip" || key === "via")) return;

    const { guestId, origin: original } = socket.data;
    const visitors: string[] = [];
    const clear = async () => {
      await Promise.all(visitors.splice(0).map((id) => this.presence.revoke(id)));
    };
    const renew = async () => {
      await Promise.all(visitors.map((id) => this.presence.heartbeat(id, socket.id)));
    };

    const apply = async (payload: unknown) => {
      const command = simulationCommandSchema.safeParse(payload);
      if (!command.success || !socket.data.revision || !socket.connected) return false;
      if (!await this.checkAccess.execute(guestId)) {
        await forbid();
        return false;
      }
      if (!socket.connected) return false;
      const input = command.data;
      if (input.action === "clear") {
        await clear();
      } else if (input.action === "origin") {
        const origin = input.location === "auto" ? original : localTestOrigin(input.location);
        if (!origin || !await this.presence.changeOrigin(guestId, socket.id, origin)) return false;
        socket.data.origin = origin;
        socket.data.lastView = undefined;
      } else {
        if (visitors.length + input.locations.length > simulationLimit) return false;
        const origins = input.locations.map(localTestOrigin);
        const queued = input.availability === "queued";
        if (origins.some((origin) => !origin || (queued && origin.precision === "unknown"))) return false;
        // The socket owns these Redis leases. No Guest credentials or users are created.
        await Promise.all(origins.map((origin) => {
          const id = `simulation:${randomUUID()}`;
          visitors.push(id);
          return this.presence.select({ guestId: id, tab: socket.id, origin }, queued ? "simulate" : "resume", input.group);
        }));
      }
      return true;
    };

    // Serialize commands so an overlapping add and clear cannot leave a stray lease.
    let pending = Promise.resolve();
    socket.on("dev:presence", (payload: unknown, reply: unknown) => {
      if (typeof reply !== "function") return;
      pending = pending.then(async () => {
        const ok = await apply(payload);
        reply({ ok, count: visitors.length });
      }).catch(() => socket.conn.close());
    });
    socket.emit("dev:ready");
    return { original, renew, clear };
  }
}
