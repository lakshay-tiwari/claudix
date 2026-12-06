import type { ApiErrorBody, ApiErrorCode } from "@claudix/shared";
import { SERVER_URL } from "./env";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ApiErrorCode | "network",
    message: string,
  ) {
    super(message);
  }
}

/** JSON fetch against the local server. Throws ApiError with the server's error code and message. */
export async function api<T>(path: string, init: Omit<RequestInit, "body"> & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      ...rest,
      // Only send a JSON content-type when there is a body; Fastify rejects empty JSON bodies.
      headers: json === undefined ? headers : { "content-type": "application/json", ...headers },
      body: json === undefined ? undefined : JSON.stringify(json),
    });
  } catch {
    throw new ApiError(0, "network", "Cannot reach the Claudix server");
  }
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = body as Partial<ApiErrorBody> | null;
    throw new ApiError(res.status, err?.error ?? "internal", err?.message ?? `${res.status} ${res.statusText}`);
  }
  return body as T;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
