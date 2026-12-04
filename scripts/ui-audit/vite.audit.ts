/* The UI audit's build of the app: the same app, plus scripts/ui-audit/hook.ts imported at the top of
   src/main.tsx (so `window.__audit` exists), built into .ui-audit/app to run from a file:// URL (this Mac's sandbox
   can't open a local port). The site's own build (vite.config.ts) never has the hook. */
import { defineConfig, mergeConfig, type Plugin } from "vite";
import { fileURLToPath } from "node:url";
import base from "../../vite.config.ts";

const hook = fileURLToPath(new URL("./hook.ts", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));

const addHook: Plugin = {
  name: "ui-audit-hook",
  enforce: "pre",
  transform(code, id) {
    if (!id.endsWith("/src/main.tsx")) return null;
    return { code: `import ${JSON.stringify(hook)};\n${code}`, map: null };
  },
};

export default mergeConfig(base, defineConfig({
  root,
  plugins: [addHook],
  build: { outDir: fileURLToPath(new URL("../../.ui-audit/app", import.meta.url)), emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  logLevel: "warn",
}));
