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

    await api("POST", "/sagas", { name: "Job search", key: "JOB" });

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

    const error = await api("POST", "/sagas", {}).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).fieldError("key")).toBe("Key must be 2–5 letters.");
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

    await expect(api("POST", "/sagas", { name: "Job search", key: "JOB" })).resolves.toEqual({ id: "1" });

    const sagaCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/sagas"));
    expect(sagaCalls).toHaveLength(2);
    expect((sagaCalls[1]![1]!.headers as Record<string, string>)["X-XSRF-TOKEN"]).toBe("fresh");
  });
});
