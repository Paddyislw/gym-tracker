// "Install the app" support. Android and desktop Chrome/Edge fire
// beforeinstallprompt, which lets a button open the real install dialog.
// iPhone and iPad have no such event: the only way is Share, then
// "Add to Home Screen", so we show a short guide instead.
import { useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISSED = "gymtracker.install.dismissed";
let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
let version = 0;
const notify = () => {
  version++;
  listeners.forEach(l => l());
};

/** Call once at start-up: the event can fire before the app has rendered. */
export function captureInstallPrompt() {
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault(); // keep it for our own Install button
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export const isStandalone = () =>
  installed ||
  window.matchMedia?.("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // iPadOS reports a Mac

export const canPrompt = () => !!deferred;

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === "accepted";
}

export const wasDismissed = () => localStorage.getItem(DISMISSED) === "1";
export function dismiss() {
  localStorage.setItem(DISMISSED, "1");
  notify();
}

export function useInstall() {
  useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => version,
  );
  const standalone = isStandalone();
  return {
    standalone,
    android: !standalone && canPrompt(),
    ios: !standalone && isIOS(),
    dismissed: wasDismissed(),
  };
}
