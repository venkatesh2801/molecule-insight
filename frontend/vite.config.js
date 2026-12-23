import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = { target: "http://localhost:8001", changeOrigin: true };

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // The Flask API serves both the prediction endpoint and /health.
    proxy: { "/api": api, "/health": api }
  },
  preview: {
    proxy: { "/api": api, "/health": api }
  }
});
