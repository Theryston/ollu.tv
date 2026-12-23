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
    let call = participant ? await this.calls.current(participant.attemptId, scope.conversationId)
      : await this.calls.claim({ namespace, actor, scope, peerTab: access.peerTab }, retryAttemptId);
    if (call?.retryUntil && call.retryUntil.getTime() <= Date.now()) {
      if (participant) return unavailable;
      if ((await this.authorize.execute(actor, scope))?.peerTab !== access.peerTab) return stale;
      return {
        ok: true, attemptId: call.id, phase: "interrupted", retryAllowed: true,
        publish: false, validForMs: 0, released: [], elapsedMs: call.elapsedMs,
      };
    }
    if (call?.retiredAt || call?.status === "finalizing") return unavailable;
    if (!call?.runtime || call.runtime.namespace !== namespace || call.runtime.mode !== access.mode) return stale;
    const { runtime } = call;
    const first = runtime.actor.tab === actor.tab;
    if ((first ? runtime.peerTab : runtime.actor.tab) !== access.peerTab ||
      (!first && runtime.peerTab !== actor.tab)) return unavailable;
    if (participant) {
      if (participant.attemptId !== call.id) return stale;
      call = await this.calls.heartbeat(call.id, first ? "first" : "second", { ...participant, at: Date.now() });
      if (!call?.runtime || call.status === "finalizing") return unavailable;
    }
    const { progress } = call.runtime;
    const connection = call.roomSid && !participant && call.status === "preparing"
      ? await this.provider.connect(call.id, runtime.identities[first ? 0 : 1])
      : undefined;
    if ((await this.authorize.execute(actor, scope))?.peerTab !== access.peerTab) return stale;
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
