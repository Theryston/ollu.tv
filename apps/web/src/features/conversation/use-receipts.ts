import {
  acknowledgeMessagesReplySchema, receiptBatchSize,
  type AcknowledgeMessages, type ChatMessage, type ConversationScope,
} from "@ollu/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { ConversationSocket } from "./use-chat";

type Action = AcknowledgeMessages["receipt"];
type Request = { command: AcknowledgeMessages; signal: AbortSignal; tab: string };

export function useReceipts(
  messages: ChatMessage[],
  queryKey: readonly unknown[],
  authorityRef: RefObject<AbortSignal | undefined>,
  socketRef?: ConversationSocket,
  scope?: ConversationScope,
) {
  const cache = useQueryClient();
  const pending = useRef(new Set<string>());
  const { conversationId, pairId } = scope ?? {};
  const { mutate } = useMutation({
    gcTime: 0,
    networkMode: "always",
    retry: 2,
    mutationFn: async ({ command, signal, tab }: Request) => {
      signal.throwIfAborted();
      const client = socketRef?.current;
      if (!client?.connected || client.id !== tab) throw new Error("Chat disconnected");
      const reply = acknowledgeMessagesReplySchema.parse(await client.timeout(5_000).emitWithAck("chat:receipt", command));
      signal.throwIfAborted();
      if (!reply.ok || client.id !== tab) throw new Error("Receipt unavailable");
    },
    onSuccess: (_, { command: { receipt, ids } }) => {
      cache.setQueryData<ChatMessage[]>(queryKey, (current) => current?.map((message) =>
        message.receipt !== "read" && ids.includes(message.id) ? { ...message, receipt } : message));
    },
    onSettled: (_, __, { command: { receipt, ids } }) => {
      for (const id of ids) pending.current.delete(receipt + id);
    },
  });

  const acknowledge = useCallback((receipt: Action, ids: string[]) => {
    const tab = socketRef?.current?.id;
    const signal = authorityRef.current;
    if (!tab || !signal || signal.aborted || !conversationId || !pairId) return;
    const batch = ids.filter((id) => !pending.current.has(receipt + id));
    for (const id of batch) pending.current.add(receipt + id);
    for (let offset = 0; offset < batch.length; offset += receiptBatchSize) {
      const command = { conversationId, pairId, ids: batch.slice(offset, offset + receiptBatchSize), receipt };
      mutate({ command, signal, tab });
    }
  }, [authorityRef, conversationId, mutate, pairId, socketRef]);

  useEffect(() => {
    acknowledge("delivered", messages.filter((message) =>
      message.from === "partner" && message.receipt === "saved").map(({ id }) => id));
  }, [acknowledge, messages]);

  return useCallback((ids: string[]) => acknowledge("read", ids), [acknowledge]);
}
