// Local data, kept exactly where and how the original app kept it:
// localStorage key "gymtracker.v1", shape {log, bw}.
import { useSyncExternalStore } from "react";
import type { Data } from "./types.ts";

export const KEY = "gymtracker.v1";

let DB: Data = { log: {}, bw: {} };
try {
  const s = localStorage.getItem(KEY);
  if (s) DB = Object.assign(DB, JSON.parse(s));
} catch {
  /* keep the empty default, as before */
}
try {
  navigator.storage?.persist?.();
} catch {
  /* not supported */
}

let version = 0;
/** Bumped when the whole screen should be rebuilt, as the original render() did. */
let epoch = 0;
export const getEpoch = () => epoch;
const listeners = new Set<() => void>();
const notify = () => {
  version++;
  listeners.forEach(l => l());
};

export const getDB = () => DB;

/** Persist after an in-place change to the data, and refresh the screen.
 *  full = rebuild the whole view (form fields reset), like the original render(). */
export function save(full = false) {
  if (full) epoch++;
  try {
    localStorage.setItem(KEY, JSON.stringify(DB));
  } catch {
    toast("Couldn't save on this device");
  }
  notify();
}

/** Replace all data (restore or clear). */
export function replace(next: Data) {
  DB = next;
  save(true);
}

export function useDataVersion() {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

/* ---------- toast ---------- */
type ToastFn = (t: string) => void;
let toastFn: ToastFn = () => {};
export const setToast = (f: ToastFn) => {
  toastFn = f;
};
export const toast = (t: string) => toastFn(t);
