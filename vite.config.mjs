import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react({ babel: { plugins: ["babel-plugin-styled-components"] } })],
  base: "./",
  server: { proxy: { "/api/": "http://127.0.0.1:8897" } },
});
