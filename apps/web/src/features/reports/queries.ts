import { reportConversationsSchema, reportReceiptSchema, type SubmitReport } from "@ollu/contracts";
import { mutationOptions, queryOptions, useQuery, type QueryClient } from "@tanstack/react-query";
import { requestJson } from "../../lib/api.ts";

export const conversations = queryOptions({
  queryKey: ["report-conversations"],
  staleTime: 0,
  gcTime: 0,
  queryFn: ({ signal }) => requestJson("/reports/conversations", reportConversationsSchema, {
    credentials: "include", signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
  }),
});

export function useReportConversations() {
  return useQuery({ ...conversations, refetchInterval: (query) => query.state.data?.length ? 5_000 : false });
}

function sendReport(input: SubmitReport) {
  return requestJson("/reports", reportReceiptSchema, {
    credentials: "include", method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input), signal: AbortSignal.timeout(8_000),
  });
}

export function clearReportConversations(client: QueryClient) {
  client.removeQueries({ queryKey: conversations.queryKey });
}

export function submitReport(client: QueryClient) {
  return mutationOptions({
    mutationFn: sendReport,
    networkMode: "always",
    onSuccess: () => { void client.invalidateQueries({ queryKey: conversations.queryKey }); },
  });
}
