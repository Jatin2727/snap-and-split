import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The app is served under /app/ so the landing page can own "/".
export default defineConfig({
  base: "/app/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8787" },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
