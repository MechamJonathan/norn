import { useEffect, useState } from "react";

export type HealthState = "checking" | "healthy" | "unhealthy";

/**
 * Asks one of the API's health endpoints how it's doing.
 * The request goes to the same origin (/api/...); in development Vite forwards it to the API (design §3.3).
 */
export function useHealth(path: "/api/v1/health/live" | "/api/v1/health/ready"): HealthState {
  const [state, setState] = useState<HealthState>("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { signal: controller.signal })
      .then((response) => setState(response.ok ? "healthy" : "unhealthy"))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState("unhealthy");
      });
    return () => controller.abort();
  }, [path]);

  return state;
}
