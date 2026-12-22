import { Injectable } from "@nestjs/common";
import { matchProbeReplySchema } from "@ollu/contracts";
import type { Visitor } from "../../presence/presence.gateway.js";
import { MatchmakingRepository } from "../matchmaking.repository.js";

@Injectable()
export class PublishMatchesService {
  private busy = false;

  constructor(private readonly matches: MatchmakingRepository) {}

  async execute(clients: Iterable<Visitor>) {
    if (this.busy) return;
    const sockets = Array.from(clients).filter((socket) => socket.data.revision);
    if (!sockets.length) return;
    this.busy = true;
    try {
      const now = Date.now();
      const changes = await this.matches.changes(sockets.map((socket) => {
        const { data, id } = socket;
        if (data.probeAt !== undefined && data.probeAt <= now) {
          data.probeAt = now + 1_000;
          socket.timeout(1_800).emit("match:probe", (error: unknown, response: unknown) => {
            if (!error && matchProbeReplySchema.safeParse(response).success && socket.connected) data.responsive = true;
          });
        }
        const responsive = data.responsive === true;
        data.responsive = false;
        return { id: data.guestId, tab: id, version: data.matchVersion, responsive };
      }));
      for (const { index, view, elapsed } of changes) {
        const socket = sockets[index]!;
        if (!socket.connected || !socket.data.revision || (socket.data.matchVersion ?? -1) >= view.version) continue;
        socket.data.matchVersion = view.version;
        socket.data.probeAt = view.status !== "idle" && view.controls ? socket.data.probeAt ?? now : undefined;
        if (elapsed === undefined) socket.emit("match:view", view);
        else socket.emit("match:view", view, elapsed);
      }
    } catch {
      // A transient snapshot failure can be retried on the next tick.
    } finally {
      this.busy = false;
    }
  }
}
