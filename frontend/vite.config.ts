import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Connect, type Plugin } from "vite";

const DEFAULT_API_TARGET = "http://localhost:5250";

function normalizeProxyTarget(value?: string) {
  return (value || DEFAULT_API_TARGET)
    .replace(/\/api\/?$/, "")
    .replace(/\/$/, "");
}

/** Serves the standalone maintenance page at /maintenance, as the production server does. */
function maintenancePathPlugin(): Plugin {
  const rewrite: Connect.NextHandleFunction = (req, _res, next) => {
    if (req.url) {
      req.url = req.url.replace(
        /^\/maintenance\/?(?=\?|$)/,
        "/maintenance.html",
      );
    }
    next();
  };
  return {
    name: "helix-maintenance-path",
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

export default defineConfig(({ mode }) => {
  // Packaging supplies only explicit public build variables, never a developer's .env.
  const deploymentBuild = process.env.HELIX_DEPLOY_BUILD === "1";
  const env = deploymentBuild ? {} : loadEnv(mode, ".", "");

  return {
    envDir: deploymentBuild ? false : ".",
    plugins: [react(), maintenancePathPlugin()],
    optimizeDeps: {
      // @microsoft/signalr already ships native ESM and breaks named exports when prebundled in Vite 8 dev.
      exclude: ["@microsoft/signalr"],
    },
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: normalizeProxyTarget(
            env.VITE_API_URL || env.VITE_API_BASE_URL,
          ),
          changeOrigin: true,
        },
        "/hubs": {
          target: normalizeProxyTarget(
            env.VITE_API_URL || env.VITE_API_BASE_URL,
          ),
          changeOrigin: true,
          ws: true,
        },
      },
    },
    build: {
      target: "es2022",
    },
  };
});
