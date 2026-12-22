import { Injectable } from "@nestjs/common";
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
      const changes = await this.matches.changes(sockets.map(({ data, id }) => ({
        id: data.guestId, tab: id, version: data.matchVersion,
      })));
      for (const { index, view } of changes) {
        const socket = sockets[index]!;
        if (!socket.connected || !socket.data.revision || (socket.data.matchVersion ?? -1) >= view.version) continue;
        socket.data.matchVersion = view.version;
        socket.emit("match:view", view);
      }
    } catch {
      // A transient snapshot failure can be retried on the next tick.
    } finally {
      this.busy = false;
    }
  }
}
