import { Injectable } from "@nestjs/common";
import { EgressStatus, ParticipantInfo_State, TrackSource, type ParticipantInfo } from "livekit-server-sdk";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { approvalMs, retryMs, type Pulse } from "../call-runtime.js";
import { CallsRepository, type Recording } from "../calls.repository.js";
import { LiveKit } from "../livekit.js";

function live(pulse: Pulse | undefined, peer: ParticipantInfo | undefined, timeout: number) {
  return pulse?.connected && Date.now() - pulse.at < timeout && peer?.state === ParticipantInfo_State.ACTIVE;
}

function sources(pulse: Pulse, peer: ParticipantInfo) {
  const tracks: string[] = [];
  for (const [sid, source] of [[pulse.microphone, TrackSource.MICROPHONE], [pulse.camera, TrackSource.CAMERA]] as const) {
    if (!sid) continue;
    if (!peer.tracks.some(track => track.sid === sid && track.source === source)) return;
    tracks.push(sid);
  }
  return tracks;
}

@Injectable()
export class AdvanceCallService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly calls: CallsRepository,
    private readonly provider: LiveKit,
  ) {}

  async execute(call: Recording) {
    const runtime = call.runtime!;
    if (call.status === "finalizing") return this.finalize(call);
    try {
      if (!await this.authorized(call)) return this.retire(call, false);
      if (call.retryUntil && Date.now() >= call.retryUntil.getTime()) {
        return this.retire(call, true);
      }
      if (!call.roomSid) {
        const { sid } = await this.provider.rooms.createRoom({ name: call.id, maxParticipants: 2, emptyTimeout: 60 });
        return this.calls.advance(call, { roomSid: sid }, {});
      }
      const { first, second, identities } = runtime;
      const peers = await this.provider.rooms.listParticipants(call.id);
      const a = peers.find(peer => peer.identity === identities[0]);
      const b = peers.find(peer => peer.identity === identities[1]);
      const timeout = call.status === "active" ? 3_000 : 6_000;
      if (!live(first, a, timeout) || !live(second, b, timeout)) {
        if (call.egressId) return this.retire(call, true);
        return this.calls.advance(call, {}, {});
      }
      if (!call.egressId) {
        const { egressId } = await this.provider.start(call);
        return this.calls.advance(call, { egressId }, {});
      }
      const left = sources(first!, a!);
      const right = sources(second!, b!);
      return await this.record(call, left && right && first!.prepared && second!.prepared ? [...left, ...right] : undefined);
    } catch {
      return this.retire(call, true);
    }
  }

  private async authorized(call: Recording) {
    const { actor, scope, peerTab, peerPairId } = call.runtime!;
    const access = await this.authorize.execute(actor, scope);
    return access?.peerTab === peerTab && access.peerPairId === peerPairId;
  }

  private async record(call: Recording, tracks: string[] | undefined) {
    const { progress } = call.runtime!;
    const job = await this.provider.job(call);
    if (job?.status === EgressStatus.EGRESS_STARTING && !progress.granted) return this.calls.advance(call, {}, {});
    if (job?.status !== EgressStatus.EGRESS_ACTIVE) return this.retire(call, true);

    // Check already released sources independently while a late device warms up.
    const prior = (progress.released ?? []).filter(sid => !tracks || tracks.includes(sid));
    if (!await this.provider.playing(call.roomSid!, prior)) {
      if (call.status === "active") return this.retire(call, true);
      return this.calls.advance(call, {}, { granted: progress.granted, interrupted: true });
    }
    if (!progress.granted) {
      if (!await this.authorized(call)) return this.retire(call, false);
      await this.provider.publication(call, true);
    }
    const ready = tracks && (tracks.length === prior.length || await this.provider.playing(call.roomSid!, tracks));
    if (ready && tracks.length > prior.length &&
      (await this.provider.job(call))?.status !== EgressStatus.EGRESS_ACTIVE) return this.retire(call, true);
    if (!await this.authorized(call)) return this.retire(call, false);
    const checkedAt = Date.now();
    const elapsed = checkedAt - (progress.checkedAt ?? checkedAt);
    if (call.retryUntil && checkedAt >= call.retryUntil.getTime()) return this.retire(call, true);
    if (call.status === "active" && elapsed > approvalMs) return this.retire(call, true);
    return this.calls.advance(call, {
      status: ready ? "active" : call.status,
      retryUntil: ready ? null : call.retryUntil,
      elapsedMs: call.elapsedMs + (call.status === "active" ? Math.max(0, elapsed) : 0),
    }, {
      granted: true, checkedAt, released: ready ? tracks : prior,
      interrupted: !ready && progress.interrupted,
    });
  }

  private async retire(call: Recording, interrupted: boolean) {
    const closing = await this.calls.advance(call, {
      status: "finalizing",
      retryUntil: call.retryUntil ?? (interrupted ? new Date(Date.now() + retryMs) : null),
    }, {
      granted: call.runtime!.progress.granted, interrupted: interrupted || call.status !== "active",
    }, true);
    if (closing) await this.finalize(closing);
  }

  private async finalize(call: Recording) {
    const progress = call.runtime!.progress;
    if (!call.retiredAt) {
      await this.provider.close(call);
      // A new attempt may start once the old room is gone, even during the upload.
      return this.calls.advance(call, { retiredAt: new Date() }, progress);
    }
    try {
      const status = await this.provider.result(call);
      if (status) return this.calls.finish(call.id, status);
    } catch {
      // Keep history attached to this attempt if object storage is temporarily unavailable.
    }
    // Uploads and transient verification failures outlive the physical room.
    // Back off without clearing the state needed to reconcile a late result.
    return this.calls.advance(call, {}, { ...progress, resultChecks: (progress.resultChecks ?? 0) + 1 });
  }
}
