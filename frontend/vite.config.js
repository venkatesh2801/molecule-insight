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
  },
  build: {
    rollupOptions: {
      output: {
        // Libraries change less often than the app, so they get their own files (and the app file stays small).
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          motion: ["framer-motion"],
          chemistry: ["@rdkit/rdkit"],
          d3: ["d3-scale", "d3-array", "d3-shape", "d3-format", "d3-interpolate"]
        }
      }
    }
  }
});
