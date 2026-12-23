import { Injectable } from "@nestjs/common";
import type { CallReply, CallSync } from "@ollu/contracts";
import { AppConfig } from "../../../config/config.module.js";
import type { MatchActor } from "../../matchmaking/match-actor.js";
import { AuthorizeConversationService } from "../../matchmaking/services/authorize-conversation.service.js";
import { approvalMs } from "../call-runtime.js";
import { CallsRepository } from "../calls.repository.js";
import { LiveKit } from "../livekit.js";

const unavailable = { ok: false, reason: "unavailable" } as const;
const stale = { ok: false, reason: "stale" } as const;

@Injectable()
export class SyncCallService {
  constructor(
    private readonly authorize: AuthorizeConversationService,
    private readonly calls: CallsRepository,
    private readonly provider: LiveKit,
    private readonly config: AppConfig,
  ) {}

  async execute(actor: MatchActor, { participant, retryAttemptId, ...scope }: CallSync): Promise<CallReply> {
    const access = await this.authorize.execute(actor, scope);
    if (access?.mode !== "voice" && access?.mode !== "video") return stale;
    if ((participant?.camera || participant?.cameraState) && access.mode !== "video") return { ok: false, reason: "invalid" };
    const namespace = this.config.presenceNamespace;
    const { peerTab, peerPairId } = access;
    const recheck = async () => {
      const current = await this.authorize.execute(actor, scope);
      if (!current) return stale;
      // A partner transfer invalidates the room but this Guest can retry.
      if (current.peerTab !== peerTab || current.peerPairId !== peerPairId) return unavailable;
    };
    let call = participant ? await this.calls.current(participant.attemptId, scope.conversationId)
      : await this.calls.claim({ namespace, actor, scope, peerTab, peerPairId }, retryAttemptId);
    if (call?.retryUntil && call.retryUntil.getTime() <= Date.now()) {
      if (participant) return unavailable;
      return await recheck() ?? {
        ok: true, attemptId: call.id, phase: "interrupted", retryAllowed: true,
        publish: false, validForMs: 0, released: [], elapsedMs: call.elapsedMs,
      };
    }
    if (call?.retiredAt || call?.status === "finalizing") return unavailable;
    if (!call?.runtime || call.runtime.namespace !== namespace || call.runtime.mode !== access.mode) return stale;
    const { runtime } = call;
    const first = runtime.actor.tab === actor.tab;
    // Control can move away and back between polls, reusing both socket IDs.
    const bound = first
      ? runtime.scope.pairId === scope.pairId && runtime.peerTab === peerTab && runtime.peerPairId === peerPairId
      : runtime.peerTab === actor.tab && runtime.peerPairId === scope.pairId &&
        runtime.actor.tab === peerTab && runtime.scope.pairId === peerPairId;
    if (!bound) return unavailable;
    if (participant) {
      if (participant.attemptId !== call.id) return stale;
      call = await this.calls.heartbeat(call.id, first ? "first" : "second", { ...participant, at: Date.now() });
      if (!call?.runtime || call.status === "finalizing") return unavailable;
    } else if (!call.roomSid && !call.leaseUntil) {
      // Return a receive-only connection on the first sync when possible.
      // The regular worker shares this lease and retries a failed room setup.
      const [opening] = await this.calls.lease(namespace, call.id);
      if (opening) {
        const room = await this.provider.createRoom(opening.id).catch(() => undefined);
        call = await this.calls.advance(opening, room ? { roomSid: room.sid } : {}, {});
        if (!call?.runtime) return unavailable;
      }
    }
    const { progress } = call.runtime;
    const connection = call.roomSid && !participant && call.status === "preparing"
      ? await this.provider.connect(call.id, runtime.identities[first ? 0 : 1])
      : undefined;
    const failure = await recheck();
    if (failure) return failure;
    const deadline = Math.min((progress.checkedAt ?? 0) + approvalMs, call.retryUntil?.getTime() ?? Infinity);
    const validForMs = Math.max(0, deadline - Date.now());
    const publish = Boolean(validForMs && progress.granted);
    return {
      ok: true, attemptId: call.id, connection, publish, validForMs,
      phase: call.status === "active" && publish ? "recording"
        : call.status === "active" || runtime.recovering || progress.interrupted ? "interrupted" : "preparing",
      released: publish ? progress.released ?? [] : [],
      elapsedMs: call.elapsedMs,
      remoteMicrophoneState: (first ? call.runtime.second : call.runtime.first)?.microphoneState,
      remoteCameraState: (first ? call.runtime.second : call.runtime.first)?.cameraState,
    };
  }
}
