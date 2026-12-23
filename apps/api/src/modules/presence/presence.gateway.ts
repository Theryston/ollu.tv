import { ForbiddenException, type OnModuleDestroy } from "@nestjs/common";
import { type OnGatewayInit, SubscribeMessage, WebSocketGateway } from "@nestjs/websockets";
import { matchCommandSchema, type MatchReply, presenceCityKey, type PresenceCity, type VisitorOrigin } from "@ollu/contracts";
import type { Server, Socket } from "socket.io";
import { ResolveVisitorOriginService } from "../geolocation/services/resolve-visitor-origin.service.js";
import { CheckGuestAccessService } from "../guests/services/check-guest-access.service.js";
import { ResolveGuestService } from "../guests/services/resolve-guest.service.js";
import { AcknowledgeMatchService } from "../matchmaking/services/acknowledge-match.service.js";
import { CancelSearchService } from "../matchmaking/services/cancel-search.service.js";
import { LeaveMatchService } from "../matchmaking/services/leave-match.service.js";
import { ListParticipantsService } from "../matchmaking/services/list-participants.service.js";
import { NextMatchService } from "../matchmaking/services/next-match.service.js";
import { PublishMatchesService } from "../matchmaking/services/publish-matches.service.js";
import { ResumeMatchService } from "../matchmaking/services/resume-match.service.js";
import { SuspendMatchService } from "../matchmaking/services/suspend-match.service.js";
import { StartSearchService } from "../matchmaking/services/start-search.service.js";
import { TransferControlService } from "../matchmaking/services/transfer-control.service.js";
import { PresenceRepository } from "./presence.repository.js";
import { EnableLocalSimulationService, type LocalSimulation } from "./services/enable-local-simulation.service.js";
import { SelectGroupService } from "./services/select-group.service.js";

export type Visitor = Socket & {
  data: {
    guestId: string;
    origin: VisitorOrigin;
    revision?: number;
    matchVersion?: number;
    probeAt?: number;
    responsive?: boolean;
    lastView?: string;
    lastCountries?: string;
    lastOrigin?: string;
    lastRoute?: string;
    simulation?: LocalSimulation;
  };
};

function currentOrigin(origin: VisitorOrigin, country: string, city?: PresenceCity): VisitorOrigin {
  if (!country) return { precision: "unknown" };
  if (!city) return { precision: "country", country };
  if (origin.precision === "city" && presenceCityKey(origin) === presenceCityKey(city)) return origin;
  // A newer tab moved networks. Only its coarse city marker is shared.
  return {
    precision: "city", country, city: city.city, region: city.region,
    latitude: city.latitude, longitude: city.longitude,
  };
}

@WebSocketGateway({ transports: ["websocket"] })
export class PresenceGateway implements OnGatewayInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private matchTimer?: NodeJS.Timeout;
  private heartbeat?: NodeJS.Timeout;
  private accessTimer?: NodeJS.Timeout;
  private busy = false;
  private checking = false;

  constructor(
    private readonly resolveGuest: ResolveGuestService,
    private readonly checkAccess: CheckGuestAccessService,
    private readonly resolveOrigin: ResolveVisitorOriginService,
    private readonly resumeMatch: ResumeMatchService,
    private readonly suspendMatch: SuspendMatchService,
    private readonly startSearch: StartSearchService,
    private readonly transferControl: TransferControlService,
    private readonly acknowledgeMatch: AcknowledgeMatchService,
    private readonly leaveMatch: LeaveMatchService,
    private readonly listParticipants: ListParticipantsService,
    private readonly nextMatch: NextMatchService,
    private readonly cancelSearch: CancelSearchService,
    private readonly publishMatches: PublishMatchesService,
    private readonly selectGroup: SelectGroupService,
    private readonly presence: PresenceRepository,
    private readonly enableSimulation: EnableLocalSimulationService,
  ) {}

  afterInit(server: Server) {
    server.use(async (socket, next) => {
      try {
        const guest = await this.resolveGuest.execute(socket.request.headers);
        if (!guest) return next(new Error("forbidden"));
        socket.data.guestId = guest.id;
        socket.data.origin = await this.resolveOrigin.execute(socket.request);
        next();
      } catch (error) {
        next(new Error(error instanceof ForbiddenException ? "forbidden" : "unavailable"));
      }
    });
    this.timer = setInterval(() => void this.broadcast(server), 250);
    this.accessTimer = setInterval(() => void this.checkParticipants(), 500);
    this.matchTimer = setInterval(() => void this.publishMatches.execute(server.sockets.sockets.values()), 100);
    this.heartbeat = setInterval(() => {
      for (const socket of server.sockets.sockets.values()) {
        if (socket.data.revision) void this.renew(socket);
      }
    }, 5_000);
  }

  handleConnection(socket: Visitor) {
    if (socket.handshake.auth?.simulation === true) {
      socket.data.simulation = this.enableSimulation.execute(socket, () => this.forbid(socket));
    }
  }

  private async checkParticipants() {
    if (this.checking) return;
    this.checking = true;
    try {
      const ids = await this.listParticipants.execute();
      await Promise.all(ids.map(async (id) => {
        if (!await this.checkAccess.execute(id, true)) await this.presence.revoke(id);
      }));
    } catch {
      // Retry transient storage failures on the next tick. Commands check access independently.
    } finally {
      this.checking = false;
    }
  }

  private async renew(socket: Visitor) {
    try {
      if (!await this.checkAccess.execute(socket.data.guestId)) return this.forbid(socket);
      if (!socket.connected) return;
      if (await this.presence.heartbeat(socket.data.guestId, socket.id)) {
        await socket.data.simulation?.renew();
        return;
      }
    } catch {
      // A failed or missing lease needs a fresh handshake and snapshot.
    }
    socket.conn.close();
  }

  private async forbid(socket: Visitor) {
    socket.data.revision = undefined;
    try {
      // End the match before disconnect handling can open a recovery window.
      await this.presence.revoke(socket.data.guestId);
    } catch {
      // Even if Redis is unavailable, the denied Guest can no longer renew.
    }
    socket.emit("presence:error", { reason: "forbidden" });
    socket.disconnect(true);
  }

  async handleDisconnect(socket: Visitor) {
    try {
      const { guestId, origin, simulation } = socket.data;
      const restore = simulation && origin !== simulation.original
        ? { original: simulation.original, override: origin } : undefined;
      await Promise.all([
        this.suspendMatch.execute({ id: guestId, tab: socket.id }),
        this.presence.disconnect(guestId, socket.id, restore),
        simulation?.clear(),
      ]);
    } catch {
      // The abandoned connection's lease still expires.
    }
  }

  @SubscribeMessage("match:command")
  async match(socket: Visitor, input: unknown): Promise<MatchReply> {
    const command = matchCommandSchema.safeParse(input);
    if (!command.success || !socket.data.revision) return { ok: false, reason: "invalid-command" };
    try {
      const actor = { id: socket.data.guestId, tab: socket.id };
      if (command.data.action === "resume") {
        return await this.resumeMatch.execute(actor, command.data.resumeId);
      }
      if (command.data.action === "transfer") {
        return await this.transferControl.execute(actor, command.data.version);
      }
      if (command.data.action === "acknowledge") {
        return await this.acknowledgeMatch.execute(actor, command.data.attemptId);
      }
      if (command.data.action === "next") {
        return await this.nextMatch.execute(actor, command.data.pairId, socket.request, command.data.fingerprint);
      }
      if (command.data.action === "leave") {
        return await this.leaveMatch.execute(actor, command.data.pairId);
      }
      if (command.data.action === "cancel") {
        return await this.cancelSearch.execute(actor, command.data.searchId, command.data.resumeId);
      }
      return await this.startSearch.execute(actor, socket.request, command.data);
    } catch (error) {
      if (error instanceof ForbiddenException) {
        await this.forbid(socket);
        return { ok: false, reason: "forbidden" };
      }
      return { ok: false, reason: "unavailable" };
    }
  }

  @SubscribeMessage("presence:select")
  select(socket: Visitor, selection: unknown) {
    return this.subscribe(socket, "select", selection);
  }

  @SubscribeMessage("presence:resume")
  resume(socket: Visitor, selection: unknown) {
    return this.subscribe(socket, "resume", selection);
  }

  private async subscribe(socket: Visitor, operation: "select" | "resume", selection: unknown) {
    try {
      const { guestId, origin } = socket.data;
      const connection = { guestId, tab: socket.id, origin };
      const revision = await this.selectGroup.execute(connection, operation, selection);
      if (!socket.connected) return this.handleDisconnect(socket);
      if (!revision) {
        socket.emit("presence:error", { reason: "invalid-selection" });
        return;
      }
      socket.data.revision = revision;
      if (operation === "resume") socket.data.matchVersion = undefined;
      socket.data.lastView = undefined;
      return revision;
    } catch (error) {
      if (error instanceof ForbiddenException) return this.forbid(socket);
      socket.emit("presence:error", { reason: "unavailable" });
      socket.conn.close();
    }
  }

  private async broadcast(server: Server) {
    if (this.busy || !server.sockets.sockets.size) return;
    this.busy = true;
    try {
      // One shared snapshot per batch. Skip subscriptions changed mid-read.
      const clients: Visitor[] = Array.from(server.sockets.sockets.values());
      const sockets = clients.filter((socket) => socket.data.revision);
      const { views, availableCountries } = await this.presence.snapshot(sockets.map((socket) => socket.data.guestId));
      // Discovery is available while a newly authenticated tab awaits its suggestion.
      const countriesKey = availableCountries.join(",");
      for (const socket of clients) {
        if (socket.data.lastCountries === countriesKey) continue;
        socket.data.lastCountries = countriesKey;
        socket.emit("presence:countries", availableCountries);
      }
      for (const [index, socket] of sockets.entries()) {
        const view = views[index];
        const current = socket.data.revision;
        if (!current) continue;
        if (!view) {
          // A different worker can revoke every tab's membership at once.
          void this.renew(socket);
          continue;
        }
        if (view.revision < current) continue;
        const { summary, revision, country } = view;
        if (revision === current && socket.data.lastView === summary.signature &&
          socket.data.lastOrigin === view.origin && socket.data.lastRoute === view.routeKey) continue;
        socket.data.revision = revision;
        socket.data.lastView = summary.signature;
        socket.data.lastOrigin = view.origin;
        socket.data.lastRoute = view.routeKey;
        const { group, online, countries, cities } = summary;
        const origin = currentOrigin(socket.data.origin, country, view.city);
        socket.emit("presence:view", { group, revision, online, countries, cities, origin, route: view.route });
      }
    } catch {
      for (const socket of server.sockets.sockets.values()) socket.conn.close();
    } finally {
      this.busy = false;
    }
  }

  onModuleDestroy() {
    clearInterval(this.timer);
    clearInterval(this.heartbeat);
    clearInterval(this.accessTimer);
    clearInterval(this.matchTimer);
  }
}
