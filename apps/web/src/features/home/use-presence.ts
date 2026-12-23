"use client";

import {
  availableCountriesSchema,
  guestSessionSchema,
  presenceErrorSchema,
  presenceRevisionSchema,
  presenceViewSchema,
  presenceTabCheckSchema,
  type PresenceTab,
  type CountryRoom,
  type PresenceGroup,
  type PresenceResume,
  type PresenceView,
} from "@ollu/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { ApiError, baseUrl, requestJson } from "@/lib/api";
import { clearReportConversations } from "../reports/queries";
import { useMatchmaking } from "./use-matchmaking";

export type Presence = {
  status: "loading" | "live" | "stale" | "unavailable";
  view: PresenceView | null;
  retryAt?: number;
};

type Choice = PresenceGroup | Pick<PresenceGroup, "mode">;

export async function openSession(signal: AbortSignal) {
  const request = () => requestJson("/guest/session", guestSessionSchema, {
    method: "POST",
    credentials: "include",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  });
  // Serialize first visits in concurrent tabs until the browser has stored the cookie.
  return navigator.locks
    ? navigator.locks.request("ollu.guest", { signal }, request)
    : request();
}

export function usePresence(
  preferred: PresenceGroup,
  ready: boolean,
  remember: (group: PresenceGroup) => void,
  reportOpen: boolean,
  closeReport: () => void,
) {
  const cache = useQueryClient();
  const { mutateAsync: establish } = useMutation({ mutationFn: openSession });
  const [restoredSession, setRestoredSession] = useState(0);
  const socket = useRef<Socket | null>(null);
  const [simulator, setSimulator] = useState<Socket>();
  const [available, setAvailable] = useState<CountryRoom[]>([]);
  const subscribed = useRef<string | undefined>(undefined);
  const revision = useRef(0);
  const pending = useRef<Choice | null>(null);
  const [presence, setPresence] = useState<Presence & { requested?: PresenceGroup }>({
    status: "loading", view: null,
  });

  const { bind, reset, recover, ...search } = useMatchmaking(socket, presence, reportOpen);

  function send(client: Socket, event: "presence:resume" | "presence:select", group: PresenceResume) {
    const choice = pending.current;
    subscribed.current = client.id;
    client.timeout(5_000).emit(event, group, (error: unknown, response: unknown) => {
      // Ignore acknowledgements for choices superseded by another click.
      if (!client.connected || choice !== pending.current) return;
      const result = presenceRevisionSchema.safeParse(response);
      // Let Socket.IO reconnect and resume from the last confirmed revision.
      if (error || !result.success) return client.io.engine.close();
      revision.current = result.data;
      // A Mode chosen during startup still needs the server's accepted Country Room.
      if (choice && "countryRoom" in choice) pending.current = null;
      if (event === "presence:resume") void recover(client);
    });
  }

  function select(group: Choice) {
    // Changing only the Mode must not turn an empty saved destination into
    // a new country selection before this tab has its initial membership.
    let requested: PresenceGroup;
    if ("countryRoom" in group) requested = group;
    else {
      const current = pending.current && "countryRoom" in pending.current
        ? pending.current : presence.view?.group ?? presence.requested;
      if (!current) {
        pending.current = group;
        return;
      }
      requested = { ...current, mode: group.mode };
    }
    pending.current = requested;
    setPresence(({ status, retryAt }) => ({
      retryAt,
      status: status === "live" ? "loading" : status, view: null, requested,
    }));
    const client = socket.current;
    if (client?.connected) send(client, "presence:select", requested);
  }

  const resume = useEffectEvent(() => {
    const client = socket.current;
    if (!client?.connected || subscribed.current === client.id) return;
    if (!ready && !(pending.current && "countryRoom" in pending.current)) return;
    const choice = pending.current && { ...preferred, ...pending.current };
    if (choice && pending.current && "countryRoom" in pending.current && !subscribed.current) {
      send(client, "presence:select", choice);
    } else if (choice && revision.current) send(client, "presence:resume", { ...choice, ifRevision: revision.current });
    else send(client, "presence:resume", choice ?? preferred);
  });

  const receive = useEffectEvent((client: Socket, message: unknown) => {
    const parsed = presenceViewSchema.safeParse(message);
    if (!parsed.success) return client.io.engine.close();
    if (pending.current && "countryRoom" in pending.current) return;
    const view = parsed.data;
    if (view.revision < revision.current) return;
    revision.current = view.revision;
    if (pending.current) {
      const { mode } = pending.current;
      pending.current = null;
      if (mode !== view.group.mode) return select({ ...view.group, mode });
    }
    remember(view.group);
    setPresence({ status: "live", view });
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let retry: ReturnType<typeof setTimeout>;

    function interrupted() {
      if (signal.aborted) return;
      setPresence((current) => ({ ...current, status: revision.current ? "stale" : "unavailable" }));
    }

    function denied() {
      if (signal.aborted) return;
      clearTimeout(retry);
      clearReportConversations(cache);
      closeReport();
      reset();
      revision.current = 0;
      pending.current = null;
      subscribed.current = undefined;
      socket.current?.disconnect();
      socket.current = null;
      setAvailable([]);
      setPresence({ status: "unavailable", view: null });
    }

    async function start() {
      try {
        await establish(signal);
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 403) return denied();
        if (error instanceof ApiError && error.retryAfterSeconds) {
          setPresence((current) => ({ ...current, status: "unavailable", retryAt: error.retryAt }));
          retry = setTimeout(start, Math.min(error.retryAfterSeconds * 1_000, 2_147_483_647));
          return;
        }
        interrupted();
        retry = setTimeout(start, 3_000);
        return;
      }
      if (!signal.aborted) connect();
    }

    function connect() {
      const url = new URL(baseUrl);
      const local = process.env.NODE_ENV === "development"
        && [window.location.hostname, url.hostname].every((name) => ["localhost", "127.0.0.1", "[::1]"].includes(name));
      const client = io(url.origin, {
        path: `${url.pathname.replace(/\/$/, "")}/socket.io`,
        transports: ["websocket"],
        withCredentials: true,
        ...(local && { auth: { simulation: true } }),
      });
      socket.current = client;
      bind(client);
      if (local) {
        client.on("dev:ready", () => setSimulator(client));
        client.on("disconnect", () => setSimulator(undefined));
      }
      client.on("connect", () => resume());
      client.on("presence:countries", (message: unknown) => {
        const countries = availableCountriesSchema.safeParse(message);
        if (!countries.success) return client.io.engine.close();
        setAvailable(countries.data);
      });
      client.on("presence:view", (message: unknown) => receive(client, message));
      client.on("disconnect", (reason) => reason === "io server disconnect" ? denied() : interrupted());
      client.on("presence:error", (message: unknown) => {
        const error = presenceErrorSchema.safeParse(message);
        if (error.success && error.data.reason === "forbidden") return denied();
        client.io.engine.close();
      });
      client.on("connect_error", (error) => {
        if (error.message === "forbidden") return denied();
        interrupted();
        if (!client.active) {
          retry = setTimeout(() => client.connect(), 3_000);
        }
      });
    }

    // Start already verified the cookie when recovering after a denial.
    if (restoredSession) connect();
    else void start();
    return () => {
      controller.abort();
      clearTimeout(retry);
      socket.current?.disconnect();
      socket.current = null;
    };
  }, [bind, cache, closeReport, establish, reset, restoredSession]);

  useEffect(() => {
    if (ready) resume();
  }, [ready]);

  const verify = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: (tab: string) => requestJson("/presence/check-tab", presenceTabCheckSchema, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tab } satisfies PresenceTab),
      signal: AbortSignal.timeout(8_000),
    }),
  });

  function enter(group: PresenceGroup) {
    const client = socket.current;
    const tab = client?.id;
    // A disconnected tab will already authenticate with the current cookie.
    if (!client) setRestoredSession((generation) => generation + 1);
    if (!client || !tab) return search.start(group);
    verify.mutate(tab, {
      onSuccess: ({ current }) => {
        if (!current && client.id === tab) {
          // A different HTTP Guest confirmed. Start from that identity's snapshots.
          client.disconnect();
          clearReportConversations(cache);
          closeReport();
          reset();
          revision.current = 0;
          pending.current = group;
          setAvailable([]);
          setPresence({ status: "loading", view: null, requested: group });
          client.connect();
        }
        search.start(group);
      },
    });
  }

  const group = presence.view?.group ?? presence.requested ?? preferred;
  return { presence, select, group, simulator, socket, available, search, enter, verifying: verify.isPending, checkFailed: verify.isError };
}
