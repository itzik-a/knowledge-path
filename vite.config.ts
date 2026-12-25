import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

/* The enricher and the feed collector also run in the app (src/jobs/, PLAN.md §43): their one
   Node import becomes src/jobs/node-shim.ts in the app's build. Vitest runs them on Node itself. */
const NODE_SHIM = fileURLToPath(new URL("./src/jobs/node-shim.ts", import.meta.url));
const nodeShim = (): Plugin => ({
  name: "kp-node-shim",
  enforce: "pre",
  resolveId(id) {
    if (process.env.VITEST) return null;
    return id === "node:crypto" ? NODE_SHIM : null;
  },
});

// base "./" keeps asset paths relative, so the build works at
// https://<user>.github.io/knowledge-path/ and from a local file alike.
export default defineConfig({
  base: "./",
  plugins: [nodeShim(), react()],
  build: { chunkSizeWarningLimit: 700 },
});
