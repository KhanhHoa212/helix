import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const DEFAULT_API_TARGET = "http://localhost:5250";

function normalizeProxyTarget(value) {
  return (value || DEFAULT_API_TARGET)
    .replace(/\/api\/?$/, "")
    .replace(/\/$/, "");
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: normalizeProxyTarget(
            env.VITE_API_URL || env.VITE_API_BASE_URL,
          ),
          changeOrigin: true,
        },
      },
    },
    build: {
      target: "es2020",
    },
  };
});
