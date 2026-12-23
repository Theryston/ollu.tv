import { appealQueueSchema, adminSessionSchema, reportQueueSchema } from "@ollu/contracts";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { ZodType } from "zod";
import { ApiError, baseUrl, requestJson } from "../../lib/api.ts";

export async function adminSession(token?: string, canRefresh = false) {
  if (!token) return canRefresh ? "refresh" : "denied";
  try {
    const session = await requestJson("/admin/session", adminSessionSchema, {
      headers: { cookie: "ollu.admin=" + encodeURIComponent(token) },
      signal: AbortSignal.timeout(8_000),
    });
    return session.authenticated ? "authenticated" : "denied";
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && canRefresh) return "refresh";
    if (error instanceof ApiError && [401, 403].includes(error.status)) return "denied";
    return "unavailable";
  }
}

let renewing: Promise<void> | undefined;

async function rotate() {
  const { authenticated } = await requestJson("/admin/refresh", adminSessionSchema, {
    credentials: "include", method: "POST", signal: AbortSignal.timeout(8_000),
  });
  if (!authenticated) throw new ApiError(401, "Session ended.");
}

async function renewAcrossTabs() {
  if (!navigator.locks) return rotate();
  return navigator.locks.request("ollu.admin.refresh", async () => {
    // Another tab may have rotated both cookies while this tab waited.
    try {
      const session = await requestJson("/admin/session", adminSessionSchema, {
        credentials: "include", signal: AbortSignal.timeout(8_000),
      });
      if (session.authenticated) return;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    await rotate();
  });
}

export function renewSession(): Promise<void> {
  renewing ??= renewAcrossTabs().finally(() => { renewing = undefined; });
  return renewing;
}

async function withRenewal<T>(request: () => Promise<T>) {
  try {
    return await request();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
    await renewSession();
    return request();
  }
}

export function adminRequest<T>(path: `/${string}`, schema: ZodType<T>, options?: RequestInit) {
  return withRenewal(() => requestJson(path, schema, { ...options, credentials: "include" }));
}

export function adminFetch(path: `/${string}`, options?: RequestInit) {
  return withRenewal(async () => {
    const response = await fetch(baseUrl + path, { ...options, cache: "no-store", credentials: "include" });
    if (response.ok) return response;
    await response.body?.cancel();
    throw new ApiError(response.status, "Media unavailable.");
  });
}

export const queue = queryOptions({
  queryKey: ["admin", "reports"],
  queryFn: ({ signal }) => adminRequest("/admin/reports", reportQueueSchema, { credentials: "include", signal }),
  gcTime: 0,
  staleTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});

export function clearAdminQueue(client: QueryClient) {
  client.removeQueries({ queryKey: ["admin"] });
}

export const appeals = queryOptions({
  queryKey: ["admin", "appeals"],
  queryFn: ({ signal }) => adminRequest("/admin/appeals", appealQueueSchema, { signal }),
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
});
