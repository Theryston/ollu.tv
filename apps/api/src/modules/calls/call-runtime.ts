import type { CallSync, ConversationScope } from "@ollu/contracts";
import type { MatchActor } from "../matchmaking/match-actor.js";

export type Binding = {
  namespace: string;
  actor: MatchActor;
  scope: ConversationScope;
  peerTab: string;
  peerPairId: string;
};
export type Pulse = NonNullable<CallSync["participant"]> & { at: number };
export type Progress = {
  granted?: boolean;
  released?: string[];
  checkedAt?: number;
  interrupted?: boolean;
  resultChecks?: number;
};
export type CallRuntime = Binding & {
  mode: "voice" | "video";
  recovering?: boolean;
  identities: [string, string];
  first?: Pulse;
  second?: Pulse;
  progress: Progress;
};

export const approvalMs = 1_500;
export const retryMs = 30_000;
