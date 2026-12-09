import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

if (location.search.includes("shot=")) document.documentElement.classList.add("shot");

// Android app: voice input and spoken replies come from native plugins (the in-app web view has none).
if (__NATIVE__) (await import("./lib/native.ts")).installNativeVoice();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (!__NATIVE__ && "serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
