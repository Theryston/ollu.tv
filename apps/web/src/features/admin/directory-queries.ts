import { type AdminVisitorQuery, adminBansSchema, adminVisitorsSchema, adminVisitorDetailSchema, adminHistorySchema } from "@ollu/contracts";
import { queryOptions } from "@tanstack/react-query";
import { adminRequest, adminFetch } from "./queries.ts";

// Only explicit navigation or refresh may start a review or extend a session.
const privateQuery = {
  gcTime: 0,
  staleTime: 0,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
};

export function visitors(filters: AdminVisitorQuery) {
  const params = new URLSearchParams({ ...filters, page: String(filters.page) });
  return queryOptions({
    ...privateQuery,
    queryKey: ["admin", "visitors", filters],
    queryFn: ({ signal }) => adminRequest(`/admin/visitors?${params}`, adminVisitorsSchema, { signal }),
  });
}

export function visitor(id: string) {
  return queryOptions({
    ...privateQuery,
    queryKey: ["admin", "visitor", id],
    queryFn: ({ signal }) => adminRequest(`/admin/visitors/${id}`, adminVisitorDetailSchema, { signal }),
  });
}

export function history(id: string) {
  return queryOptions({
    ...privateQuery,
    queryKey: ["admin", "conversation", id],
    queryFn: async ({ signal }) => {
      // Strict Mode discards its first subscription synchronously. Let it
      // cancel before the API records an access, without caching real reviews.
      await Promise.resolve();
      signal.throwIfAborted();
      return adminRequest(`/admin/conversations/${id}`, adminHistorySchema, { signal });
    },
  });
}

export function media(conversation: string, kind: "attachments" | "recordings", id: string) {
  return queryOptions({
    ...privateQuery,
    queryKey: ["admin", "media", conversation, kind, id],
    queryFn: async ({ signal }) => {
      const response = await adminFetch(`/admin/conversations/${conversation}/${kind}/${id}`, { signal });
      return response.blob();
    },
  });
}

export function bans(id: string) {
  return queryOptions({
    ...privateQuery,
    queryKey: ["admin", "bans", id],
    queryFn: ({ signal }) => adminRequest(`/admin/visitors/${id}/bans`, adminBansSchema, { signal }),
  });
}
