import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  cacheDir: fileURLToPath(
    new URL("../node_modules/.vite-admin", import.meta.url),
  ),
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5195,
    strictPort: true,
    proxy: { "/api/": "http://127.0.0.1:8897" },
  },
  build: { outDir: "../dist-admin", emptyOutDir: true },
});
