"use client";

import {
  matchRecoveryMs, matchReplySchema, matchViewSchema, searchElapsedSchema,
  type MatchCommand, type MatchProbeReply, type MatchReply, type MatchView, type PresenceGroup,
} from "@ollu/contracts";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import type { Socket } from "socket.io-client";
import { resetCallPreferences } from "@/features/conversation/call-preferences";
import { searchFingerprint } from "./search-fingerprint";
import type { Presence } from "./use-presence";

type Failure = Exclude<Extract<MatchReply, { ok: false }>["reason"], "rate-limited"> | { retryAt: number };
type Attempt = { group: PresenceGroup; phase: "changing" | "ready" | "sent"; canceled: boolean };

export function useMatchmaking(socket: RefObject<Socket | null>, presence: Presence, reportOpen: boolean) {
  const [view, setView] = useState<(MatchView & { resuming?: boolean }) | null>(null);
  const latest = useRef<MatchView | null>(null);
  // Keep this tab's capability in memory. A second tab must explicitly transfer control.
  const resumeId = useRef<string | undefined>(undefined);
  const returning = useRef<string | undefined>(undefined);
  const canceling = useRef<string | null>(null);
  const leaving = useRef<string | null>(null);
  const restarted = useRef<MatchView | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const [timerStart, setTimerStart] = useState<number>();
  const [starting, setStarting] = useState<PresenceGroup | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  // An offline tab cannot receive the expiry snapshot. Drop its private UI
  // after the grace period and let the server confirm the state on reconnect.
  const offlineConversation = presence.status === "stale" && view?.status === "reconnecting" && view.controls
    ? view.conversationId : undefined;
  useEffect(() => {
    if (!offlineConversation) return;
    const expiry = window.setTimeout(() => {
      setView((current) => current?.status === "reconnecting" && current.conversationId === offlineConversation
        ? null : current);
    }, matchRecoveryMs);
    return () => clearTimeout(expiry);
  }, [offlineConversation]);

  const accept = useCallback((next: MatchView) => {
    if (latest.current && next.version <= latest.current.version) return;
    // Changing target briefly produces an idle snapshot while the Guest
    // remains in Search. Reset only on an actual return to the homepage.
    // A canceled automatic restart can receive this idle snapshot before
    // the original Start callback unwinds. That cancellation is terminal.
    if (next.status === "idle" && (!attempt.current || attempt.current.canceled) && (!latest.current ||
      (latest.current.status !== "idle" && latest.current.controls))) resetCallPreferences();
    if (next.status === "idle" || !next.controls) resumeId.current = undefined;
    if (!("searchId" in next) || next.searchId !== canceling.current) canceling.current = null;
    if (next.status !== "idle") setFailure(null);
    if (!("startedAt" in next)) setTimerStart(undefined);
    latest.current = next;
    // Before Resume, the new socket is an observer. Keep the Conversation
    // suspended until the server confirms control or reports a takeover.
    if (returning.current && (canceling.current || "partner" in next || (next.status === "departed" && next.controls))) return;
    setView(next);
  }, []);

  const reset = useCallback((interrupted = false) => {
    returning.current = interrupted ? resumeId.current ?? returning.current : undefined;
    resumeId.current = undefined;
    if (!returning.current) {
      latest.current = null;
      canceling.current = null;
    }
    attempt.current = null;
    if (!returning.current || canceling.current) setView(null);
    else setView((current) => current && "partner" in current
      ? { ...current, status: "reconnecting", resuming: true } : current);
    setStarting(null);
    setFailure(null);
  }, []);

  const sendTo = useCallback(async function command(client: Socket | null, input: MatchCommand): Promise<MatchView | undefined> {
    if (!client?.connected) return;
    const connection = client.id;

    try {
      // Collect after the mutation boundary to keep raw signals out of the cache.
      const payload = input.action === "start" || input.action === "next"
        ? { ...input, fingerprint: await searchFingerprint() } : input;
      if (!client.connected || client.id !== connection) return;
      if (input.action === "start" && attempt.current?.canceled) return;
      const reply = matchReplySchema.parse(await client.timeout(5_000).emitWithAck("match:command", payload));
      // A reconnect always gets its own snapshot. Never replay a buffered action.
      if (client.id !== connection) return;
      if (!reply.ok) {
        if (input.action === "cancel" && canceling.current === input.searchId) {
          canceling.current = null;
          const pending = latest.current;
          if (pending) setView(pending);
          if (pending?.status === "connecting" && pending.controls && pending.searchId === input.searchId) {
            void command(client, { action: "acknowledge", attemptId: pending.attemptId });
          }
        }
        // A newer snapshot resolves races between tabs. Avoid showing a
        // failed Start when a former controller's reply arrives late.
        if (input.action !== "acknowledge" && reply.reason !== "stale" && reply.reason !== "not-controller") {
          setFailure(reply.reason === "rate-limited"
            ? { retryAt: Date.now() + reply.retryAfterSeconds * 1_000 } : reply.reason);
        }
        return;
      }
      accept(reply.view);
      if (reply.resumeId && latest.current && "controls" in latest.current && latest.current.controls) {
        resumeId.current = reply.resumeId;
      }
      return reply.view;
    } catch {
      if (client.id === connection) {
        setFailure("unavailable");
        client.io.engine.close();
      }
    }
  }, [accept]);

  const recover = useCallback(async (client: Socket) => {
    const id = returning.current;
    if (!id) return;
    const connection = client.id;
    const searchId = canceling.current;
    await sendTo(client, searchId
      ? { action: "cancel", searchId, resumeId: id }
      : { action: "resume", resumeId: id });
    if (client.id !== connection) return;
    returning.current = undefined;
    const current = latest.current;
    if (current && ("partner" in current || (current.status === "departed" && current.controls))) setView(current);
    // Cancel may have been pressed during the resume round trip.
    if (!searchId && current && "searchId" in current && current.controls && current.searchId === canceling.current) {
      await sendTo(client, { action: "cancel", searchId: current.searchId });
    }
  }, [sendTo]);

  const { mutateAsync } = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: ({ input, connection }: { input: MatchCommand; connection: string }) => {
      const client = socket.current;
      if (client?.id !== connection) return Promise.resolve(undefined);
      return sendTo(client, input);
    },
  });

  async function send(input: MatchCommand) {
    if (input.action === "cancel") canceling.current = input.searchId;
    const connection = socket.current?.id;
    if (!connection || returning.current) {
      if (input.action === "cancel") setView(null);
      return;
    }
    return mutateAsync({ input, connection });
  }

  const bind = useCallback((client: Socket) => {
    // A fresh subscription may have restarted its version sequence after grace.
    client.on("connect", () => { latest.current = null; });
    client.on("match:probe", (reply: unknown) => {
      if (typeof reply === "function") reply(true satisfies MatchProbeReply);
    });
    client.on("match:view", (message: unknown, sample: unknown) => {
      const parsed = matchViewSchema.safeParse(message);
      if (!parsed.success) return client.io.engine.close();
      const next = parsed.data;
      if ("startedAt" in next && (!latest.current || latest.current.version <= next.version)) {
        const elapsed = searchElapsedSchema.safeParse(sample);
        if (!elapsed.success) return client.io.engine.close();
        setTimerStart(performance.now() - elapsed.data);
      }
      accept(next);
      // A background tab can reply without waiting for a render or globe animation.
      if (next.status === "connecting" && next.controls && latest.current?.version === next.version &&
        !attempt.current?.canceled && canceling.current !== next.searchId) {
        void sendTo(client, { action: "acknowledge", attemptId: next.attemptId });
      }
    });
    client.on("disconnect", () => reset(true));
  }, [accept, reset, sendTo]);

  function start(group: PresenceGroup) {
    if (attempt.current) return;
    setFailure(null);
    attempt.current = { group, phase: "ready", canceled: false };
    setStarting(group);
  }

  const requeue = !reportOpen && view?.status === "departed" && view.controls && presence.status === "live" && !failure
    ? view : null;

  const submit = useEffectEvent(() => {
    if (!view || presence.status !== "live") return;
    // Only the controlling tab starts another Search. Use the departing
    // pair's exact selection and version, even after a transfer or reconnect.
    if (requeue && latest.current === requeue && restarted.current !== requeue &&
      !attempt.current && leaving.current !== requeue.pairId) {
      restarted.current = requeue;
      start(requeue.group);
    }
    const request = attempt.current;
    if (request?.phase !== "ready") return;
    request.phase = "sent";
    void send({ action: "start", group: request.group, version: view.version }).then(async (accepted) => {
      if (request !== attempt.current) return;
      if (request.canceled && accepted && "searchId" in accepted && accepted.controls) {
        await send({ action: "cancel", searchId: accepted.searchId });
      } else if (request.canceled && view.status === "departed" && latest.current === view && view.controls) {
        // Start was rejected. Cancel still means leaving the previous pair.
        setFailure(null);
        leave();
      }
      attempt.current = null;
      setStarting(null);
    });
  });
  useEffect(() => submit(), [presence.status, starting, view, reportOpen]);

  function retry(group: PresenceGroup) {
    // Origin comes from the handshake. Keep the saved selection on a fresh estimate.
    const client = socket.current;
    if (!client) return;
    client.disconnect().connect();
    start(group);
  }

  async function change(next: PresenceGroup, select: () => void) {
    const current = latest.current;
    if (attempt.current || canceling.current || presence.status !== "live" ||
      (current?.status !== "searching" && current?.status !== "waiting-for-new") || !current.controls ||
      (current.group.countryRoom === next.countryRoom && current.group.mode === next.mode)) return;

    // Keep the globe and Back handler mounted across the server's idle snapshot.
    // A second Cancel during the handoff must also stop the replacement search.
    const request: Attempt = { group: next, phase: "changing", canceled: false };
    attempt.current = request;
    setStarting(next);
    const result = await send({ action: "cancel", searchId: current.searchId });
    if (attempt.current !== request) return;
    if (request.canceled || result?.status !== "idle" || latest.current?.version !== result.version) {
      attempt.current = null;
      setStarting(null);
      return;
    }
    request.phase = "ready";
    select();
  }

  async function cancelForReport() {
    const current = latest.current;
    if (attempt.current || canceling.current || returning.current || !current || !("searchId" in current) ||
      !current.controls || current !== view) return;
    const result = await send({ action: "cancel", searchId: current.searchId });
    if (result?.status === "idle" && latest.current?.version === result.version) return current.group;
  }

  function cancel() {
    const request = attempt.current;
    if (request) {
      request.canceled = true;
      if (request.phase === "ready") {
        attempt.current = null;
        setStarting(null);
      }
      return;
    }
    const current = latest.current ?? view;
    if (current && "searchId" in current && current.controls) {
      void send({ action: "cancel", searchId: current.searchId });
    } else if (current?.status === "departed" && current.controls) {
      leave();
    }
  }

  function next() {
    const current = latest.current;
    if (current && "partner" in current && current.controls) {
      void send({ action: "next", pairId: current.pairId });
    }
  }

  function leave() {
    const current = latest.current;
    if (current && "pairId" in current && current.controls && leaving.current !== current.pairId) {
      leaving.current = current.pairId;
      void send({ action: "leave", pairId: current.pairId }).finally(() => {
        if (leaving.current === current.pairId) leaving.current = null;
      });
    }
  }

  const active = view && view.status !== "idle" && !requeue ? view : null;
  function transfer() {
    if (active && !active.controls) void send({ action: "transfer", version: active.version });
  }

  const interrupted = view?.status === "idle" && view.reason === "origin-changed";
  const feedback = interrupted && !failure
    ? presence.view?.origin.precision === "unknown" ? "unknown-origin" : "origin-changed"
    : failure;
  return {
    bind, reset, recover, start, retry, change, cancel, cancelForReport, next, leave, transfer, active,
    starting: requeue?.group ?? starting, timerStart, failure: feedback,
  };
}
