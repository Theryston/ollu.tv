import {
  chatChangedSchema, chatHistoryReplySchema, chatSendReplySchema,
  type ChatHistory, type ChatMessage, type ChatSend, type ConversationScope,
} from "@ollu/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Socket } from "socket.io-client";

import { useReceipts } from "./use-receipts";
import { fetchAttachment, InvalidAttachment, uploadAttachment, type AttachmentIssue, type OpenMedia } from "./attachments";

export type ConversationSocket = RefObject<Socket | null>;

type RecoverCaption = (issue: AttachmentIssue) => boolean;
type DraftMedia = { file: File; viewOnce: boolean };
export type SendChat = (text: string, clientId?: string, media?: DraftMedia, recover?: RecoverCaption) => boolean;
type Submission = { input: ChatSend; tab: string; media?: DraftMedia; signal: AbortSignal; recover?: RecoverCaption };

export type Unsent = {
  id: string;
  from: "self";
  text: string;
  state: "pending" | "failed";
  media?: DraftMedia;
  progress?: number;
  invalid?: AttachmentIssue;
  recover?: RecoverCaption;
};

// Several receipt notifications may arrive before a history refresh completes.
function historyCursor() {
  let earliest = 0;
  return {
    start: () => earliest,
    include: (after: number) => { earliest = Math.min(earliest, after); },
    clear: () => { earliest = Infinity; },
  };
}

export function useChat(socket?: ConversationSocket, scope?: ConversationScope, enabled = true) {
  const { conversationId, pairId } = scope ?? {};
  const [outbox, setOutbox] = useState<Unsent[]>([]);
  const cache = useQueryClient();
  const queryKey = useMemo(() => ["conversation", conversationId, "chat"] as const, [conversationId]);
  const [refreshFrom] = useState(historyCursor);
  const history = useQuery(queryOptions({
    queryKey,
    enabled: enabled && !!scope && !!socket,
    networkMode: "always",
    retry: 3,
    gcTime: 0,
    initialData: [] as ChatMessage[],
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const client = socket?.current;
      if (!enabled || !client?.connected || !conversationId || !pairId) throw new Error("No active Conversation");
      const tab = client.id;
      const cursor = refreshFrom.start();
      const messages = (cache.getQueryData<ChatMessage[]>(queryKey) ?? []).filter(({ sequence }) => sequence <= cursor);
      while (true) {
        const after = messages.at(-1)?.sequence ?? 0;
        const request: ChatHistory = { conversationId, pairId, after };
        const reply = chatHistoryReplySchema.parse(await client.timeout(5_000).emitWithAck("chat:history", request));
        signal.throwIfAborted();
        if (!reply.ok || client.id !== tab) throw new Error("History unavailable");
        for (const message of reply.messages) {
          if (message.conversationId !== conversationId || message.sequence <= (messages.at(-1)?.sequence ?? 0)) {
            throw new Error("Unexpected message");
          }
          messages.push(message);
        }
        if (!reply.more || !reply.messages.length) {
          refreshFrom.clear();
          // A local receipt may have settled during this read.
          const current = cache.getQueryData<ChatMessage[]>(queryKey);
          return messages.map((message, index) => {
            const known = current?.[index];
            if (known?.id !== message.id) return message;
            if (known.attachment?.opened && !message.attachment?.opened) message = { ...message, attachment: known.attachment };
            if (known.receipt === "saved" || message.receipt === "read") return message;
            return { ...message, receipt: known.receipt };
          });
        }
      }
    },
  }));
  const { refetch } = history;
  const authority = useRef<AbortSignal | undefined>(undefined);
  useLayoutEffect(() => {
    const client = socket?.current;
    if (!client || !conversationId || !pairId || !enabled) return;
    // Queued sends can outlive the tab's control even while its socket stays connected.
    const controller = new AbortController();
    authority.current = controller.signal;
    function changed(event: unknown) {
      const update = chatChangedSchema.safeParse(event);
      if (!update.success || update.data.conversationId !== conversationId) return;
      if (update.data.after !== undefined) {
        refreshFrom.include(update.data.after);
      }
      void refetch();
    }
    client.on("chat:changed", changed);
    return () => {
      controller.abort();
      refreshFrom.include(0);
      client.off("chat:changed", changed);
      void cache.cancelQueries({ queryKey, exact: true });
    };
  }, [cache, conversationId, enabled, pairId, queryKey, refetch, refreshFrom, socket]);

  const markRead = useReceipts(history.data, queryKey, authority, socket, enabled ? scope : undefined);

  const { mutate } = useMutation({
    networkMode: "always",
    gcTime: 0,
    scope: { id: `chat:${conversationId}` },
    mutationFn: async ({ input, tab, media, signal }: Submission) => {
      signal.throwIfAborted();
      const client = socket?.current;
      if (!client?.connected || client.id !== tab) throw new Error("Chat disconnected");
      const update = (progress: number) => setOutbox((current) => current.map((item) =>
        item.id === input.clientId ? { ...item, progress } : item));
      const reply = chatSendReplySchema.parse(media
        ? await uploadAttachment({ ...input, tab, ...(media.viewOnce && { viewOnce: "true" }) }, media.file, signal, update)
        : await client.timeout(5_000).emitWithAck("chat:send", input));
      signal.throwIfAborted();
      if (!reply.ok || client.id !== tab || reply.message.clientId !== input.clientId ||
        reply.message.conversationId !== input.conversationId) throw new Error("Send failed");
      return reply.message;
    },
    onError: (error, { input, recover, signal }) => {
      const invalid = error instanceof InvalidAttachment ? error.issue : undefined;
      if (invalid && !signal.aborted && recover?.(invalid)) {
        setOutbox((current) => current.filter((item) => item.id !== input.clientId));
        return;
      }
      setOutbox((current) => current.map((item) => item.id === input.clientId
        ? { ...item, state: "failed", invalid, media: invalid ? undefined : item.media }
        : item));
    },
    onSuccess: (message) => {
      // Never advance the history cursor past an unseen message from the other Guest.
      cache.setQueryData<ChatMessage[]>(queryKey, (current) =>
        current && message.sequence === (current.at(-1)?.sequence ?? 0) + 1 ? [...current, message] : current);
      void refetch().then(({ data }) => {
        if (data) setOutbox((current) => current.filter((item) =>
          !data.some((saved) => saved.from === "self" && saved.clientId === item.id)));
      });
    },
  });

  function send(text: string, clientId: string = crypto.randomUUID(), media?: DraftMedia, recover?: RecoverCaption) {
    const tab = socket?.current?.id;
    const signal = authority.current;
    if (!scope || !tab || !signal || signal.aborted) return false;
    const pending: Unsent = { id: clientId, text, media, recover, from: "self", state: "pending" };
    setOutbox((current) => [...current.filter((item) => item.id !== clientId), pending]);
    mutate({ input: { ...scope, text, clientId }, tab, media, signal, recover });
    return true;
  }

  const open: OpenMedia = async (messageId, attachment, signal) => {
    const client = socket?.current;
    const tab = client?.id;
    const active = authority.current;
    if (!scope || !client?.connected || !tab || !active) throw new Error("No active Conversation");
    const lifetime = AbortSignal.any([active, signal]);
    const media = await fetchAttachment({ ...scope, messageId, tab }, attachment, lifetime, () => {
      cache.setQueryData<ChatMessage[]>(queryKey, (messages) => messages?.map((message) =>
        message.id === messageId ? { ...message, attachment: { ...attachment, opened: true } } : message));
    });
    if (client.id !== tab || lifetime.aborted) {
      await media.release?.();
      throw new Error("No active Conversation");
    }
    return media;
  };

  // A peer's reply or a history refresh may settle an uncertain send before its acknowledgment.
  const unsent = outbox.filter((item) =>
    !history.data.some((message) => message.from === "self" && message.clientId === item.id));
  return {
    loading: enabled && history.isFetching && (!history.data.length || history.failureCount > 0),
    retryHistory: enabled && scope && history.isError && !history.isFetching ? () => void refetch() : undefined,
    messages: [...history.data, ...unsent],
    unread: history.data.filter(({ from, receipt }) => from === "partner" && receipt !== "read").length,
    markRead: enabled && scope ? markRead : undefined,
    send: enabled && scope ? send : undefined,
    open: enabled && scope ? open : undefined,
  };
}
