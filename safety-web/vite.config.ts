import { TanStackRouterVite } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

/**
 * 部署前缀。默认部署在站点根目录（`/`）；
 * 若要放到子目录（如 `https://host/ui/safety/`），构建时带上 APP_BASE=/ui/safety/。
 */
const base = process.env.APP_BASE || "/";

export default defineConfig({
  base,
  plugins: [TanStackRouterVite(), react(), tsConfigPaths()],
  optimizeDeps: {
    include: ["html2canvas", "jspdf", "jszip"],
  },
  publicDir: "public",
  server: {
    host: true,
    port: 5174,
    open: "/t1/overview",
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
