import { chatHistoryReplySchema, type ChatHistory, type ChatMessage, type ConversationScope } from "@ollu/contracts";
import { queryOptions, type QueryClient } from "@tanstack/react-query";

type Transport = {
  id?: string;
  connected: boolean;
  timeout(ms: number): { emitWithAck(event: "chat:history", input: ChatHistory): Promise<unknown> };
};

// Several receipt notifications may arrive before a history refresh completes.
export function historyCursor() {
  let earliest = 0;
  return {
    start: () => earliest,
    include: (after: number) => { earliest = Math.min(earliest, after); },
    clear: () => { earliest = Infinity; },
  };
}

export function chatHistory(
  cache: QueryClient, refreshFrom: ReturnType<typeof historyCursor>, socket?: { current: Transport | null },
  scope?: ConversationScope, enabled = true,
) {
  const { conversationId, pairId } = scope ?? {};
  const queryKey = ["conversation", conversationId, "chat"] as const;
  return queryOptions({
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
        if (!reply.ok || !client.connected || socket?.current !== client || client.id !== tab) throw new Error("History unavailable");
        for (const message of reply.messages) {
          if (message.conversationId !== conversationId || message.sequence <= (messages.at(-1)?.sequence ?? 0)) {
            throw new Error("Unexpected message");
          }
          messages.push(message);
        }
        if (reply.more && !reply.messages.length) throw new Error("Missing history page");
        if (!reply.more) {
          refreshFrom.clear();
          // A local receipt may have settled during this read.
          const current = cache.getQueryData<ChatMessage[]>(queryKey);
          const byId = new Map(current?.map(message => [message.id, message]));
          return messages.map((message) => {
            const known = byId.get(message.id);
            if (!known) return message;
            if (known.attachment?.opened && !message.attachment?.opened) message = { ...message, attachment: known.attachment };
            if (known.receipt === "saved" || message.receipt === "read") return message;
            return { ...message, receipt: known.receipt };
          });
        }
      }
    },
  });
}
