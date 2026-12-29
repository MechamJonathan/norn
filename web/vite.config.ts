/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // The original injects a <style> element, which our Content-Security-Policy blocks.
      "react-style-singleton": fileURLToPath(new URL("./src/shared/ui/styleSingleton.ts", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in development (design §3.3): the browser only talks to Vite,
    // and Vite forwards /api/* to the API on port 5080.
    proxy: {
      "/api": "http://localhost:5080",
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: { modules: { classNameStrategy: "non-scoped" } },
  },
});
