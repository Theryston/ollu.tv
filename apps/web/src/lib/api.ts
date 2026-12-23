import { guestBanSchema, rateLimitSchema, type GuestBan } from "@ollu/contracts";
import type { ZodType } from "zod";

function apiBaseUrl() {
  const url = new URL(process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001");
  // Keep the host-only Guest cookie on the host the browser actually opened.
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
    const loopback = ["127.0.0.1", "localhost"];
    const { hostname } = window.location;
    if (loopback.includes(url.hostname) && (loopback.includes(hostname) || hostname === process.env.NEXT_PUBLIC_LAN_IP)) {
      url.hostname = hostname;
    }
  }
  return url.href.replace(/\/+$/, "");
}

export const baseUrl = apiBaseUrl();

export class ApiError extends Error {
  readonly status: number;

  readonly retryAfterSeconds?: number;
  readonly retryAt?: number;

  readonly ban?: GuestBan;

  constructor(status: number, message: string, details?: number | GuestBan) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    if (typeof details === "number") {
      this.retryAfterSeconds = details;
      this.retryAt = Date.now() + details * 1_000;
    } else this.ban = details;
  }
}

export async function requestJson<T>(
  path: `/${string}`,
  schema: ZodType<T>,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { cache: "no-store", ...options });
  if (!response.ok) {
    const message = `API request failed (HTTP ${response.status}).`;
    if (response.status === 403 && (path === "/guest/session" || path === "/guest/confirm-age")) {
      const parsed = guestBanSchema.safeParse(await response.json().catch(() => null));
      throw new ApiError(response.status, message, parsed.data);
    }
    if (response.status === 429) {
      const parsed = rateLimitSchema.safeParse(await response.json().catch(() => null));
      throw new ApiError(response.status, message, parsed.data?.retryAfterSeconds);
    }
    await response.body?.cancel();
    throw new ApiError(response.status, message);
  }

  const body = await response.text();
  try {
    return schema.parse(JSON.parse(body));
  } catch {
    // Parser errors can contain private response data.
    throw new ApiError(response.status, "The API returned an invalid response.");
  }
}
