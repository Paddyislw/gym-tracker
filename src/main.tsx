import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/app.css";
import "./styles/cloud.css";
import { initAccount } from "./lib/account.ts";
import { scheduleSync, startSync } from "./lib/sync.ts";
import { captureInstallPrompt } from "./lib/install.ts";
import { App } from "./App.tsx";

// pick the signed-in account (if any) before the first render, then sync
initAccount(() => scheduleSync(0));
startSync();
captureInstallPrompt();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  try {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  } catch {
    /* ignore */
  }
}
