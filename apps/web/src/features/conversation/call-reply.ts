import { callReplySchema } from "@ollu/contracts";

export function readCallReply(input: unknown, tab?: string, currentTab?: string, attemptId?: string) {
  const reply = callReplySchema.safeParse(input);
  if (!reply.success || !currentTab || currentTab !== tab ||
    (reply.data.ok && attemptId && reply.data.attemptId !== attemptId)) throw new Error("Invalid call response");
  return reply.data;
}
