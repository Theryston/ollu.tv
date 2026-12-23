import { z } from "zod";
import { conversationScopeSchema } from "./conversation.ts";

const microphoneState = z.enum(["pending", "unavailable", "live", "muted"]);
export type MicrophoneState = z.infer<typeof microphoneState>;
const cameraState = z.enum(["pending", "unavailable", "live", "off"]);
export type CameraState = z.infer<typeof cameraState>;

const track = z.string().regex(/^TR_[a-zA-Z0-9_-]{1,100}$/);
export const callSyncSchema = conversationScopeSchema.extend({
  retryAttemptId: z.uuidv7().optional(),
  participant: z.strictObject({
    attemptId: z.uuidv7(),
    connected: z.boolean(),
    prepared: z.boolean(),
    microphone: track.optional(),
    microphoneState: microphoneState.optional(),
    camera: track.optional(),
    cameraState: cameraState.optional(),
  }).optional(),
}).refine(command => !command.participant || !command.retryAttemptId);
export type CallSync = z.infer<typeof callSyncSchema>;

export const callReplySchema = z.discriminatedUnion("ok", [
  z.strictObject({
    ok: z.literal(true),
    attemptId: z.uuidv7(),
    phase: z.enum(["preparing", "recording", "interrupted"]),
    elapsedMs: z.int().nonnegative(),
    remoteMicrophoneState: microphoneState.optional(),
    remoteCameraState: cameraState.optional(),
    connection: z.strictObject({ url: z.url({ protocol: /^wss?$/ }), token: z.string().min(1) }).optional(),
    retryAllowed: z.literal(true).optional(),
    publish: z.boolean(),
    released: z.array(track),
    validForMs: z.int().nonnegative(),
  }),
  z.strictObject({ ok: z.literal(false), reason: z.enum(["invalid", "stale", "unavailable"]) }),
]);
export type CallReply = z.infer<typeof callReplySchema>;
export type CallState = Extract<CallReply, { ok: true }>;
