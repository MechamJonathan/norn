import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "./client";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/problem+json" } });
}

describe("api client", () => {
  beforeEach(() => {
    document.cookie = "XSRF-TOKEN=token%2Babc; path=/";
  });

  it("sends the CSRF token from the cookie on state-changing requests (NFR-SEC-03)", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(201, { id: "1" }));

    await api("POST", "/sagas", { body: { name: "Job search", key: "JOB" } });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/sagas");
    expect((init!.headers as Record<string, string>)["X-XSRF-TOKEN"]).toBe("token+abc");
  });

  it("does not send the CSRF header on reads", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, []));

    await api("GET", "/sagas");

    expect((fetchMock.mock.calls[0]![1]!.headers as Record<string, string>)["X-XSRF-TOKEN"]).toBeUndefined();
  });

  it("turns Problem Details into an ApiError with field errors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json(400, { title: "One or more validation errors occurred.", errors: { key: ["Key must be 2–5 letters."] } }),
    );

    const error = await api("POST", "/sagas", { body: { name: "", key: "" } }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).fieldError("key")).toBe("Key must be 2–5 letters.");
  });
});

describe("the contract (QR-TEST-03)", () => {
  it("fills in the path and the query, leaving out what isn't set", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(200, {}));

    await api("GET", "/quests/{questId}/log", { path: { questId: "a/b" } });
    await api("GET", "/quests/{questId}/log", { path: { questId: "q1" }, query: { before: undefined } });
    await api("GET", "/quests/{questId}/log", { path: { questId: "q1" }, query: { before: "e 9" } });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/quests/a%2Fb/log", "/api/v1/quests/q1/log", "/api/v1/quests/q1/log?before=e+9",
    ]);
  });

  it("refuses to compile a call the API wouldn't understand", () => {
    // Never run: `tsc` checks it, and fails if any of these lines *does* compile.
    const wrong = () => [
      // @ts-expect-error no such endpoint
      api("GET", "/ravens"),
      // @ts-expect-error that path has no such method
      api("DELETE", "/sagas"),
      // @ts-expect-error the ID is missing
      api("GET", "/quests/{id}"),
      // @ts-expect-error the version is missing
      api("DELETE", "/quests/{id}", { path: { id: "q1" } }),
      // @ts-expect-error not a status
      api("POST", "/sagas/{sagaId}/quests", { path: { sagaId: "s1" }, body: { title: "Fix resume", status: "doing" } }),
      // @ts-expect-error no such field
      api("PATCH", "/tasks/{id}", { path: { id: "t1" }, body: { done: true } }),
      // @ts-expect-error a Quest's title is `title`
      api("GET", "/quests/{id}", { path: { id: "q1" } }).then((quest) => quest.name),
    ];
    expect(wrong).toBeTypeOf("function");
  });
});

describe("stale CSRF token", () => {
  it("fetches a fresh token and retries once when the server rejects the old one", async () => {
    document.cookie = "XSRF-TOKEN=stale; path=/";
    let attempts = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/auth/csrf")) {
        document.cookie = "XSRF-TOKEN=fresh; path=/";
        return new Response(null, { status: 204 });
      }
      attempts++;
      return attempts === 1
        ? json(403, { title: "Missing or invalid CSRF token." })
        : json(201, { id: "1" });
    });

    await expect(api("POST", "/sagas", { body: { name: "Job search", key: "JOB" } })).resolves.toEqual({ id: "1" });

    const sagaCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/sagas"));
    expect(sagaCalls).toHaveLength(2);
    expect((sagaCalls[1]![1]!.headers as Record<string, string>)["X-XSRF-TOKEN"]).toBe("fresh");
  });
});
