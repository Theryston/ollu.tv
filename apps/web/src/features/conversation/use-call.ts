import type { ConversationScope } from "@ollu/contracts";
import { useEffect, useState } from "react";
import type { CallSession, CallView } from "./call-session";
import type { ConversationSocket } from "./use-chat";

export function useCall(socket?: ConversationSocket, scope?: ConversationScope, video = false) {
  const { conversationId, pairId } = scope ?? {};
  const [view, setView] = useState<CallView>({ phase: "preparing", elapsedMs: 0 });
  useEffect(() => {
    const client = socket?.current;
    if (!conversationId || !pairId || !client?.connected) return;
    const controller = client.id;
    let disposed = false;
    let session: CallSession | undefined;
    void import("./call-session").then(({ CallSession }) => {
      if (disposed || !client.connected || client.id !== controller) return;
      session = new CallSession(client, { conversationId, pairId }, setView, video);
      session.start();
    }).catch(() => {
      if (!disposed) setView({ phase: "interrupted", elapsedMs: 0 });
    });
    return () => {
      disposed = true;
      session?.stop();
    };
  }, [conversationId, pairId, socket, video]);
  return scope ? view : undefined;
}
