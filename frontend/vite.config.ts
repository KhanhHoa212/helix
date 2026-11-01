import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const DEFAULT_API_TARGET = "http://localhost:5250";

function normalizeProxyTarget(value?: string) {
  return (value || DEFAULT_API_TARGET)
    .replace(/\/api\/?$/, "")
    .replace(/\/$/, "");
}

export default defineConfig(({ mode }) => {
  // Packaging supplies only explicit public build variables, never a developer's .env.
  const deploymentBuild = process.env.HELIX_DEPLOY_BUILD === "1";
  const env = deploymentBuild ? {} : loadEnv(mode, ".", "");

  return {
    envDir: deploymentBuild ? false : ".",
    plugins: [react()],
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
        "/ai-voice": {
          target: env.VITE_AI_VOICE_URL || "http://localhost:5050",
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/ai-voice/, ""),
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
