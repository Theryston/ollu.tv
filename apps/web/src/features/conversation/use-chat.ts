import {
  chatChangedSchema, chatHistoryReplySchema, chatSendReplySchema,
  type ChatHistory, type ChatMessage, type ChatSend, type ConversationScope,
} from "@ollu/contracts";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, type RefObject } from "react";
import type { Socket } from "socket.io-client";

export type ConversationSocket = RefObject<Socket | null>;

export function useChat(socket?: ConversationSocket, scope?: ConversationScope) {
  const { conversationId, pairId } = scope ?? {};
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
    mutationFn: async ({ input, tab }: { input: ChatSend; tab: string }) => {
      const client = socket?.current;
      if (!client?.connected || client.id !== tab) throw new Error("Chat disconnected");
      const reply = chatSendReplySchema.parse(await client.timeout(5_000).emitWithAck("chat:send", input));
      if (!reply.ok || client.id !== tab || reply.message.clientId !== input.clientId ||
        reply.message.conversationId !== input.conversationId) throw new Error("Send failed");
      return reply.message;
    },
    onSuccess: () => { void refetch(); },
  });

  function send(text: string) {
    const tab = socket?.current?.id;
    if (!scope || !tab) return false;
    mutate({ input: { ...scope, text, clientId: crypto.randomUUID() }, tab });
    return true;
  }

  return { messages: history.data, send: scope ? send : undefined };
}
