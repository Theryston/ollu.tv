import { adminSessionSchema, reportQueueSchema } from "@ollu/contracts";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { ApiError, requestJson } from "../../lib/api.ts";

export async function adminSession(token?: string) {
  if (!token) return "denied";
  try {
    const session = await requestJson("/admin/session", adminSessionSchema, {
      headers: { cookie: "ollu.admin=" + encodeURIComponent(token) },
      signal: AbortSignal.timeout(8_000),
    });
    return session.authenticated ? "authenticated" : "denied";
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) return "denied";
    return "unavailable";
  }
}

export const queue = queryOptions({
  queryKey: ["admin", "reports"],
  queryFn: ({ signal }) => requestJson("/admin/reports", reportQueueSchema, { credentials: "include", signal }),
  gcTime: 0,
  staleTime: 0,
  refetchOnReconnect: false,
});

export function clearAdminQueue(client: QueryClient) {
  client.removeQueries({ queryKey: queue.queryKey });
}
