/** An error response from the API, in Problem Details form (design §6.3). */
export class ApiError extends Error {
  readonly status: number;
  readonly errors: Record<string, string[]>;

  constructor(status: number, title: string, errors: Record<string, string[]> = {}) {
    super(title);
    this.status = status;
    this.errors = errors;
  }

  /** The first message for a field, if the API reported one. */
  fieldError(field: string): string | undefined {
    return this.errors[field]?.[0];
  }
}

function readCookie(name: string): string | undefined {
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

async function ensureCsrfToken(forceRefresh = false): Promise<string> {
  if (forceRefresh || !readCookie("XSRF-TOKEN")) await fetch("/api/v1/auth/csrf", { credentials: "same-origin" });
  return readCookie("XSRF-TOKEN") ?? "";
}

/** The API's answer when the CSRF token is missing or was issued with keys that have since changed. */
const CSRF_REJECTED = "Missing or invalid CSRF token.";

/**
 * Calls the API. Same origin, cookie session, and the CSRF header on every
 * state-changing request (design §8.3).
 */
export async function api<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  try {
    return await send<T>(method, path, body, false);
  } catch (error) {
    // A stale CSRF token (e.g. after a deploy rotated the server's keys): fetch a fresh one and retry once.
    if (method !== "GET" && error instanceof ApiError && error.status === 403 && error.message === CSRF_REJECTED) {
      return send<T>(method, path, body, true);
    }
    throw error;
  }
}

async function send<T>(method: string, path: string, body: unknown, refreshCsrf: boolean): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-XSRF-TOKEN"] = await ensureCsrfToken(refreshCsrf);

  const response = await fetch(`/api/v1${path}`, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) return undefined as T;

  const isJson = response.headers.get("content-type")?.includes("json") ?? false;
  const data = isJson ? await response.json() : undefined;

  if (!response.ok) {
    throw new ApiError(response.status, data?.title ?? response.statusText ?? "Request failed", data?.errors ?? {});
  }
  return data as T;
}
