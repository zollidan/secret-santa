import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: "serve",
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    // Локальный мок Convex-бэкенда (только dev-сервер) для визуальных
    // проверок и e2e без обращения к production-данным.
    alias:
      command === "serve" && process.env.VITE_MOCK_CONVEX === "1"
        ? [{ find: /^convex\/react$/, replacement: fileURLToPath(new URL("./dev/mockConvex.tsx", import.meta.url)) }]
        : [],
  },
}));