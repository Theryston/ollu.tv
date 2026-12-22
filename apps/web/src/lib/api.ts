import type { ZodType } from "zod";

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001";
export const baseUrl = apiUrl.replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function requestJson<T>(
  path: `/${string}`,
  schema: ZodType<T>,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { cache: "no-store", ...options });
  if (!response.ok) {
    await response.body?.cancel();
    throw new ApiError(response.status, `API request failed (HTTP ${response.status}).`);
  }

  const body = await response.text();
  try {
    return schema.parse(JSON.parse(body));
  } catch {
    // Parser errors can contain private response data.
    throw new ApiError(response.status, "The API returned an invalid response.");
  }
}
