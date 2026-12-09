import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Two builds from the same source:
//   vite build                 -> dist/          the website / PWA, served under /app/ with a same-origin API
//   vite build --mode android  -> dist-android/  the files packaged inside the Android app (Capacitor)
// The Android app cannot use a same-origin API, so it gets the server's HTTPS address at build time.
// No secret is involved: the address is public and the API key stays on the server.
const PRODUCTION_API = "https://snap-and-split.onrender.com";

export default defineConfig(({ mode }) => {
  const native = mode === "android";
  const apiBase = native ? (process.env.SS_API_BASE || PRODUCTION_API).replace(/\/+$/, "") : "";
  // A packaged app must talk to the server over HTTPS. Plain HTTP is accepted only for a local test build.
  if (native && !apiBase.startsWith("https://") && !process.env.SS_ALLOW_INSECURE_API) {
    throw new Error(`The Android build needs an https:// server address, got "${apiBase}".`);
  }
  return {
    base: native ? "/" : "/app/",
    define: { __NATIVE__: JSON.stringify(native), __API_BASE__: JSON.stringify(apiBase) },
    plugins: [
      react(),
      tailwindcss(),
      // index.html links icons under /app/; inside the Android app the files sit at the root.
      { name: "android-paths", transformIndexHtml: (html: string) => (native ? html.replaceAll('"/app/', '"/') : html) },
    ],
    server: { port: 5173, proxy: { "/api": "http://localhost:8787" } },
    build: { outDir: process.env.SS_OUT_DIR || (native ? "dist-android" : "dist"), emptyOutDir: true },
  };
});
