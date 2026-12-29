import { request, type FullConfig } from "@playwright/test";

/** Waits until Norn answers, so a slow start isn't mistaken for a failing test. */
export default async function waitForNorn(config: FullConfig) {
  const { baseURL } = config.projects[0]!.use;
  const api = await request.newContext({ baseURL, ignoreHTTPSErrors: true });
  let last = "";
  for (let second = 0; second < 60; second++) {
    try {
      const response = await api.get("/api/v1/health/ready");
      if (response.ok()) return await api.dispose();
      last = `status ${response.status()}`;
    } catch (error) {
      last = String(error).split("\n")[0]!;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Norn isn't answering at ${baseURL} (${last}). Start it with: npm run up`);
}
