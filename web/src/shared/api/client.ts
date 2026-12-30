import type { paths } from "./schema";

/** An error response from the API, in Problem Details form (design §6.3). */
export class ApiError extends Error {
  readonly status: number;
  readonly errors: Record<string, string[]>;
  /** The whole Problem Details body, e.g. the current Quest that comes with a 412. */
  readonly body: Record<string, unknown>;

  constructor(status: number, title: string, errors: Record<string, string[]> = {}, body: Record<string, unknown> = {}) {
    super(title);
    this.status = status;
    this.errors = errors;
    this.body = body;
  }

  /** 409 or 412: the change was based on an out-of-date view (design §6.2). The UI treats both the same. */
  get isConflict(): boolean {
    return this.status === 409 || this.status === 412;
  }

  /** The first message for a field, if the API reported one. */
  fieldError(field: string): string | undefined {
    return this.errors[field]?.[0];
  }
}

/**
 * What to tell the member when a change is refused: the API's own reason if it gave one. Without an answer, or with
 * a server error, there's no useful reason, so say `otherwise`.
 */
export function whyRefused(error: unknown, field: string, otherwise: string): string | undefined {
  if (!error) return undefined;
  return error instanceof ApiError && error.status < 500 ? (error.fieldError(field) ?? error.message) : otherwise;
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

// What the API accepts and returns, by path and method, from the generated contract (design §6.6).

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Operation<P extends keyof paths, M extends Method> = paths[P][Lowercase<M> & keyof paths[P]];
type Json<T> = T extends { content: { "application/json": infer Body } } ? Body : never;

/** The paths that have this method. */
type PathFor<M extends Method> = {
  [P in keyof paths]: Operation<P, M> extends { responses: unknown } ? P : never;
}[keyof paths];

/** The body of a successful answer; `undefined` when there isn't one (204). */
type Result<Op> = Op extends { responses: { 200: infer R } | { 201: infer R } } ? Json<R> : undefined;

/** What has to be sent: the path's IDs, a body, the version being changed. Nothing the contract doesn't mention. */
type Input<Op> =
  & (Op extends { parameters: { path: infer Path } } ? { path: Path } : { path?: never })
  & (Op extends { parameters: { query?: infer Query } } ? { query?: Query } : { query?: never })
  & (Op extends { requestBody: infer Body } ? { body: Json<Body> } : { body?: never })
  & (Op extends { parameters: { header: { "If-Match": string } } } ? { ifMatch: string } : { ifMatch?: never });

type Sent = { path?: Record<string, string>; query?: Record<string, string | undefined>; body?: unknown; ifMatch?: string };

/** Fills in a path's `{id}`s and adds the query, leaving out values that aren't set. */
function urlFor(path: string, { path: ids = {}, query = {} }: Sent): string {
  const filled = path.replace(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(ids[name]!));
  const set = Object.entries(query).filter((entry): entry is [string, string] => entry[1] !== undefined);
  return `/api/v1${filled}${set.length > 0 ? `?${new URLSearchParams(set)}` : ""}`;
}

/**
 * Calls the API. Same origin, cookie session, and the CSRF header on every
 * state-changing request (design §8.3).
 *
 * The path is written as the contract has it, e.g. `api("GET", "/quests/{id}", { path: { id } })`. What to send and
 * what comes back follow from it, so a call that doesn't match the API doesn't compile.
 */
export async function api<M extends Method, P extends PathFor<M>>(
  method: M,
  path: P,
  ...input: Record<never, never> extends Input<Operation<P, M>> ? [input?: Input<Operation<P, M>>] : [input: Input<Operation<P, M>>]
): Promise<Result<Operation<P, M>>> {
  const [sent = {}] = input as [Sent?];
  const call = (refreshCsrf: boolean): Promise<Result<Operation<P, M>>> => send(method, path, sent, refreshCsrf);
  try {
    return await call(false);
  } catch (error) {
    // A stale CSRF token (e.g. after a deploy rotated the server's keys): fetch a fresh one and retry once.
    if (method !== "GET" && error instanceof ApiError && error.status === 403 && error.message === CSRF_REJECTED) {
      return call(true);
    }
    throw error;
  }
}

async function send<T>(method: Method, path: string, sent: Sent, refreshCsrf: boolean): Promise<T> {
  const { body, ifMatch } = sent;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") headers["X-XSRF-TOKEN"] = await ensureCsrfToken(refreshCsrf);
  // The version this change is based on (design §6.4): the server refuses it if the Quest has moved on.
  if (ifMatch !== undefined) headers["If-Match"] = `"${ifMatch}"`;

  const response = await fetch(urlFor(path, sent), {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) return undefined as T;

  const isJson = response.headers.get("content-type")?.includes("json") ?? false;
  const data = isJson ? await response.json() : undefined;

  if (!response.ok) {
    throw new ApiError(response.status, data?.title ?? (response.statusText || "Request failed"), data?.errors ?? {}, data ?? {});
  }
  return data as T;
}
