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
    let retry: number | undefined;
    void import("./call-session").then(({ CallSession }) => {
      const start = () => {
        if (disposed || !client.connected || client.id !== controller) return;
        // A failed poll before the new room opens has no fresh duration.
        // The component is keyed by the stable Conversation ID.
        session = new CallSession(client, { conversationId, pairId }, next => {
          setView(previous => ({ ...next, elapsedMs: Math.max(previous.elapsedMs, next.elapsedMs) }));
        }, video, () => {
          retry = window.setTimeout(start, 750);
        });
        session.start();
      };
      start();
    }).catch(() => {
      if (!disposed) setView(previous => ({ phase: "interrupted", elapsedMs: previous.elapsedMs }));
    });
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      session?.stop();
    };
  }, [conversationId, pairId, socket, video]);
  return scope ? view : undefined;
}
