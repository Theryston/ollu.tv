import type { ConversationScope } from "@ollu/contracts";
import { useEffect, useState } from "react";
import type { CallSession, CallView } from "./call-session";
import type { ConversationSocket } from "./use-chat";

export function useCall(socket?: ConversationSocket, scope?: ConversationScope, video = false, reconnecting = false): CallView | undefined {
  const { conversationId, pairId } = reconnecting ? {} : scope ?? {};
  const [view, setView] = useState<CallView>({ phase: "preparing" });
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
          setView(previous => ({
            ...next,
            elapsedMs: next.elapsedMs === undefined ? previous.elapsedMs : Math.max(previous.elapsedMs ?? 0, next.elapsedMs),
          }));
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
      if (session) {
        session.stop();
        // A fresh Match controller must not inherit old tracks, controls or recording status.
        setView(previous => ({ phase: "interrupted", elapsedMs: previous.elapsedMs }));
      }
    };
  }, [conversationId, pairId, socket, video]);
  if (!scope) return;
  return reconnecting ? { phase: "interrupted", elapsedMs: view.elapsedMs } : view;
}
