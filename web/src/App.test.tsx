import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "./App";

function mockApi(responses: Record<string, number>) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const status = responses[String(input)] ?? 404;
    return new Response(status === 200 ? "Healthy" : "Unhealthy", { status });
  });
}

describe("App status panel", () => {
  it("shows the API and database as Healthy when both checks pass", async () => {
    mockApi({ "/api/v1/health/live": 200, "/api/v1/health/ready": 200 });

    render(<App />);

    expect(screen.getByRole("heading", { name: "Hello, Norn" })).toBeInTheDocument();
    expect(await screen.findAllByText("Healthy")).toHaveLength(2);
  });

  it("shows the database as Unreachable when the readiness check fails", async () => {
    mockApi({ "/api/v1/health/live": 200, "/api/v1/health/ready": 503 });

    render(<App />);

    expect(await screen.findByText("Unreachable")).toBeInTheDocument();
    expect(await screen.findByText("Healthy")).toBeInTheDocument();
  });
});
