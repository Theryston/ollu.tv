import {
  chatChangedSchema, chatHistoryReplySchema, chatSendReplySchema,
  type ChatHistory, type ChatMessage, type ChatSend, type ConversationScope,
} from "@ollu/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { Socket } from "socket.io-client";

import { fetchAttachment, InvalidAttachment, uploadAttachment, type OpenPhoto } from "./attachments";

export type ConversationSocket = RefObject<Socket | null>;

export type Unsent = {
  id: string;
  from: "self";
  text: string;
  state: "pending" | "failed";
  file?: File;
  progress?: number;
  invalid?: boolean;
};

export function useChat(socket?: ConversationSocket, scope?: ConversationScope) {
  const { conversationId, pairId } = scope ?? {};
  const [outbox, setOutbox] = useState<Unsent[]>([]);
  const uploads = useRef(new Set<AbortController>());
  useEffect(() => {
    const active = uploads.current;
    return () => { for (const controller of active) controller.abort(); };
  }, [conversationId, pairId]);
  const cache = useQueryClient();
  const queryKey = ["conversation", conversationId, "chat"] as const;
  const history = useQuery(queryOptions({
    queryKey,
    enabled: !!scope && !!socket,
    networkMode: "always",
    gcTime: 0,
    initialData: [] as ChatMessage[],
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const client = socket?.current;
      if (!client?.connected || !conversationId || !pairId) throw new Error("No active Conversation");
      const tab = client.id;
      const messages = [...(cache.getQueryData<ChatMessage[]>(queryKey) ?? [])];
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
        if (!reply.more || !reply.messages.length) return messages;
      }
    },
  }));
  const { refetch } = history;
  useEffect(() => {
    const client = socket?.current;
    if (!client || !conversationId) return;
    function changed(event: unknown) {
      const update = chatChangedSchema.safeParse(event);
      if (update.success && update.data.conversationId === conversationId) void refetch();
    }
    client.on("chat:changed", changed);
    return () => { client.off("chat:changed", changed); };
  }, [conversationId, refetch, socket]);

  const { mutate } = useMutation({
    networkMode: "always",
    gcTime: 0,
    scope: { id: `chat:${conversationId}` },
    mutationFn: async ({ input, tab, file }: { input: ChatSend; tab: string; file?: File }) => {
      const client = socket?.current;
      if (!client?.connected || client.id !== tab) throw new Error("Chat disconnected");
      const controller = new AbortController();
      if (file) uploads.current.add(controller);
      const update = (progress: number) => setOutbox((current) => current.map((item) =>
        item.id === input.clientId ? { ...item, progress } : item));
      const reply = chatSendReplySchema.parse(file
        ? await uploadAttachment({ ...input, tab }, file, controller.signal, update)
          .finally(() => uploads.current.delete(controller))
        : await client.timeout(5_000).emitWithAck("chat:send", input));
      if (!reply.ok || client.id !== tab || reply.message.clientId !== input.clientId ||
        reply.message.conversationId !== input.conversationId) throw new Error("Send failed");
      return reply.message;
    },
    onError: (error, { input }) => {
      setOutbox((current) => current.map((item) => item.id === input.clientId
        ? { ...item, state: "failed", invalid: error instanceof InvalidAttachment }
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

  function send(text: string, clientId: string = crypto.randomUUID(), file?: File) {
    const tab = socket?.current?.id;
    if (!scope || !tab) return false;
    const pending: Unsent = { id: clientId, text, file, from: "self", state: "pending" };
    setOutbox((current) => [...current.filter((item) => item.id !== clientId), pending]);
    mutate({ input: { ...scope, text, clientId }, tab, file });
    return true;
  }

  const open: OpenPhoto = async (messageId, attachment, signal) => {
    const client = socket?.current;
    const tab = client?.id;
    if (!scope || !client?.connected || !tab) throw new Error("No active Conversation");
    const file = await fetchAttachment({ ...scope, messageId, tab }, attachment, signal);
    if (client.id !== tab) throw new Error("No active Conversation");
    return file;
  };

  // A peer's reply or a history refresh may settle an uncertain send before its acknowledgment.
  const unsent = outbox.filter((item) =>
    !history.data.some((message) => message.from === "self" && message.clientId === item.id));
  return { messages: [...history.data, ...unsent], send: scope ? send : undefined, open: scope ? open : undefined };
}
