// Local data. Signed out, the app uses localStorage key "gymtracker.v1" exactly
// as the original app did. Signed in, each account has its own key
// ("gymtracker.u.<userId>") with the same {log, bw} shape, plus an outbox of
// changes waiting to be sent to Supabase. "gymtracker.v1" is never changed by
// a signed-in session, so it stays as a fallback copy.
import { useSyncExternalStore } from "react";
import type { Data } from "./types.ts";

export const KEY = "gymtracker.v1";
export const userKey = (uid: string) => `gymtracker.u.${uid}`;

/** Outbox entry key: "log|<date>|<tk>" or "bw|<date>"; value: edit time (ms). */
export type Outbox = Record<string, number>;

function load(key: string): Data {
  const DB: Data = { log: {}, bw: {} };
  try {
    const s = localStorage.getItem(key);
    if (s) return Object.assign(DB, JSON.parse(s));
  } catch {
    /* keep the empty default, as before */
  }
  return DB;
}
function loadJSON<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

let uid: string | null = null;
let DB: Data = load(KEY);
let outbox: Outbox = {};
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
const dirtyListeners = new Set<() => void>();
export const onDirty = (f: () => void) => {
  dirtyListeners.add(f);
  return () => {
    dirtyListeners.delete(f);
  };
};

export const getDB = () => DB;
export const currentUser = () => uid;
export const dataKey = () => (uid ? userKey(uid) : KEY);
export const getOutbox = () => outbox;
export const outboxCount = () => Object.keys(outbox).length;

/** Switch between the signed-out data and an account's data. */
export function switchAccount(next: string | null) {
  if (next === uid) return;
  uid = next;
  DB = load(dataKey());
  outbox = uid ? loadJSON<Outbox>(userKey(uid) + ".outbox", {}) : {};
  epoch++;
  notify();
}

function writeOutbox() {
  if (uid) localStorage.setItem(userKey(uid) + ".outbox", JSON.stringify(outbox));
}

/** Persist after an in-place change to the data, and refresh the screen.
 *  full = rebuild the whole view (form fields reset), like the original render().
 *  changed = outbox keys of what changed, to be sent to the account. */
export function save(full = false, changed: string[] = []) {
  if (uid && changed.length) {
    const now = Date.now();
    for (const k of changed) outbox[k] = now;
  }
  try {
    localStorage.setItem(dataKey(), JSON.stringify(DB));
    writeOutbox();
  } catch {
    toast("Couldn't save on this device");
  }
  if (full) epoch++;
  notify();
  if (uid && changed.length) dirtyListeners.forEach(f => f());
}

/** Every outbox key that differs between two data sets. */
function diffKeys(a: Data, b: Data): string[] {
  const keys: string[] = [];
  const dates = new Set([...Object.keys(a.log), ...Object.keys(b.log)]);
  for (const d of dates) {
    const ta = a.log[d] || {},
      tb = b.log[d] || {};
    for (const tk of new Set([...Object.keys(ta), ...Object.keys(tb)]))
      if (JSON.stringify(ta[tk]) !== JSON.stringify(tb[tk])) keys.push(`log|${d}|${tk}`);
  }
  for (const d of new Set([...Object.keys(a.bw), ...Object.keys(b.bw)])) if (a.bw[d] !== b.bw[d]) keys.push(`bw|${d}`);
  return keys;
}

/** Replace all data (restore or clear). */
export function replace(next: Data) {
  const changed = diffKeys(DB, next);
  DB = next;
  save(true, changed);
}

/** Copy entries into the current data (import). Returns how many changed. */
export function mergeIn(src: Data): number {
  const next: Data = JSON.parse(JSON.stringify(DB));
  for (const [d, day] of Object.entries(src.log || {})) {
    next.log[d] = next.log[d] || {};
    for (const [tk, e] of Object.entries(day)) next.log[d][tk] = e;
  }
  for (const [d, kg] of Object.entries(src.bw || {})) next.bw[d] = kg;
  const changed = diffKeys(DB, next);
  DB = next;
  save(true, changed);
  return changed.length;
}

/** Apply rows that came from the account (sync pull). Adds no outbox entries. */
export function applyRemote(f: (db: Data, pending: Outbox) => boolean) {
  // rebuild the screen unless the person is typing in a box right now
  if (f(DB, outbox)) save(document.activeElement?.tagName !== "INPUT");
}

/** Drop outbox entries that were sent, unless they were edited again since. */
export function clearSent(sent: Outbox) {
  for (const [k, t] of Object.entries(sent)) if (outbox[k] === t) delete outbox[k];
  writeOutbox();
  notify();
}

export function useDataVersion() {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => version,
  );
}
export const refresh = notify;

/** Read the signed-out (original) data without switching to it. */
export const legacyData = () => load(KEY);

/* ---------- toast ---------- */
type ToastFn = (t: string) => void;
let toastFn: ToastFn = () => {};
export const setToast = (f: ToastFn) => {
  toastFn = f;
};
export const toast = (t: string) => toastFn(t);
