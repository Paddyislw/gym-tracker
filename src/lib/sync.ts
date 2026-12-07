// Offline-first sync. Every edit is saved on the phone first and queued in the
// outbox; this module sends the outbox to Supabase when online, then pulls
// changes made on other devices. Nothing is removed from the outbox until the
// server has accepted it.
import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sb } from "./supabase.ts";
import { DEFAULT_PLAN } from "./config.ts";
import { applyRemote, clearSent, currentUser, getDB, getOutbox, onDirty, outboxCount, userKey, type Outbox } from "./store.ts";
import { getAccount, loadPlans, type PlanRow } from "./account.ts";
import type { Entry } from "./types.ts";

/* ---------- track keys: "dayId:exKey" for Paddy Workout V1, "slug/dayId:exKey" for other plans ---------- */
export function parseTk(tk: string) {
  const slash = tk.indexOf("/");
  const slug = slash >= 0 ? tk.slice(0, slash) : DEFAULT_PLAN;
  const rest = slash >= 0 ? tk.slice(slash + 1) : tk;
  const colon = rest.indexOf(":");
  return { slug, dayId: +rest.slice(0, colon), exKey: rest.slice(colon + 1) };
}
export const makeTk = (slug: string, dayId: number, exKey: string) =>
  slug === DEFAULT_PLAN ? `${dayId}:${exKey}` : `${slug}/${dayId}:${exKey}`;

/* ---------- status ---------- */
export interface SyncStatus {
  state: "idle" | "syncing" | "offline" | "error";
  lastSyncedAt: number | null;
  error: string | null;
  pending: number;
}
let status: SyncStatus = { state: "idle", lastSyncedAt: null, error: null, pending: 0 };
const listeners = new Set<() => void>();
function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p, pending: outboxCount() };
  listeners.forEach(l => l());
}
export function useSyncStatus() {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => status,
  );
}

const metaKey = (uid: string) => userKey(uid) + ".sync";
const readMeta = (uid: string): { pulledLogs?: string; pulledBw?: string; lastSyncedAt?: number } => {
  try {
    return JSON.parse(localStorage.getItem(metaKey(uid)) || "{}");
  } catch {
    return {};
  }
};
const writeMeta = (uid: string, m: ReturnType<typeof readMeta>) => localStorage.setItem(metaKey(uid), JSON.stringify(m));

/* ---------- scheduling ---------- */
let running = false,
  again = false,
  timer: number | undefined;

export function scheduleSync(delay = 2000) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), delay);
}

export function startSync() {
  onDirty(() => scheduleSync(2000));
  window.addEventListener("online", () => scheduleSync(500));
  window.addEventListener("offline", () => setStatus({ state: "offline" }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") scheduleSync(500);
  });
  window.setInterval(() => {
    if (outboxCount()) scheduleSync(0);
  }, 60_000);
  const uid = currentUser();
  if (uid) setStatus({ lastSyncedAt: readMeta(uid).lastSyncedAt ?? null });
}

export async function syncNow(): Promise<void> {
  const client = sb(),
    uid = currentUser();
  if (!client || !uid) return;
  if (!navigator.onLine) return setStatus({ state: "offline" });
  if (running) {
    again = true;
    return;
  }
  running = true;
  setStatus({ state: "syncing", error: null });
  try {
    let plans = getAccount().plans;
    if (!plans.length) plans = await loadPlans();
    await push(client, uid, plans);
    await pull(client, uid, plans);
    const m = readMeta(uid);
    m.lastSyncedAt = Date.now();
    writeMeta(uid, m);
    setStatus({ state: "idle", lastSyncedAt: m.lastSyncedAt });
  } catch (e) {
    setStatus({ state: navigator.onLine ? "error" : "offline", error: e instanceof Error ? e.message : String(e) });
  } finally {
    running = false;
    if (again) {
      again = false;
      scheduleSync(0);
    }
  }
}

/* ---------- push ---------- */
export async function push(client: SupabaseClient, uid: string, plans: PlanRow[]) {
  const ob: Outbox = { ...getOutbox() };
  if (!Object.keys(ob).length) return;
  const bySlug = new Map(plans.map(p => [p.slug, p]));
  const DB = getDB();
  const logs: Record<string, unknown>[] = [],
    bws: Record<string, unknown>[] = [];
  const sentLogs: Outbox = {},
    sentBw: Outbox = {};
  for (const [key, t] of Object.entries(ob)) {
    const parts = key.split("|");
    const at = new Date(t).toISOString();
    if (parts[0] === "log") {
      const date = parts[1],
        tk = parts.slice(2).join("|");
      const { slug, dayId, exKey } = parseTk(tk);
      const plan = bySlug.get(slug);
      if (!plan) continue; // plan not known yet: keep it in the outbox
      const item = plan.data.days.find(d => d.id === dayId)?.items.find(i => i.k === exKey);
      const e: Entry | undefined = DB.log[date]?.[tk];
      logs.push({
        user_id: uid,
        date,
        plan_id: plan.id,
        day_id: dayId,
        ex_key: exKey,
        sets: e ? { w: Array.from(e.w ?? [], x => x ?? null), r: Array.from(e.r ?? [], x => x ?? null) } : { w: [], r: [] },
        spec: item ? { s: item.s, lo: item.lo, hi: item.hi, inc: item.inc, ty: item.ty } : {},
        lift: item?.lift ?? null,
        deleted: !e,
        client_updated_at: at,
      });
      sentLogs[key] = t;
    } else if (parts[0] === "bw") {
      const date = parts[1],
        kg = DB.bw[date];
      bws.push({ user_id: uid, date, kg: kg ?? null, deleted: kg == null, client_updated_at: at });
      sentBw[key] = t;
    }
  }
  for (let i = 0; i < logs.length; i += 500) {
    const { error } = await client
      .from("workout_logs")
      .upsert(logs.slice(i, i + 500), { onConflict: "user_id,date,plan_id,day_id,ex_key" });
    if (error) throw new Error(error.message);
  }
  clearSent(sentLogs);
  for (let i = 0; i < bws.length; i += 500) {
    const { error } = await client.from("body_weights").upsert(bws.slice(i, i + 500), { onConflict: "user_id,date" });
    if (error) throw new Error(error.message);
  }
  clearSent(sentBw);
}

/* ---------- pull ---------- */
const OVERLAP_MS = 60_000; // re-read the last minute each time; applying a row twice is harmless

interface LogRow {
  date: string;
  plan_id: string;
  day_id: number;
  ex_key: string;
  sets: Entry;
  deleted: boolean;
  client_updated_at: string;
  updated_at: string;
}
interface BwRow {
  date: string;
  kg: number | null;
  deleted: boolean;
  client_updated_at: string;
  updated_at: string;
}

export async function pull(client: SupabaseClient, uid: string, plans: PlanRow[]) {
  const slugById = new Map(plans.map(p => [p.id, p.slug]));
  const meta = readMeta(uid);

  const since = (iso?: string) => new Date(iso ? Date.parse(iso) - OVERLAP_MS : 0).toISOString();
  let cursor = since(meta.pulledLogs);
  for (;;) {
    const { data, error } = await client
      .from("workout_logs")
      .select("date, plan_id, day_id, ex_key, sets, deleted, client_updated_at, updated_at")
      .gt("updated_at", cursor)
      .order("updated_at")
      .limit(1000);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as LogRow[];
    if (!rows.length) break;
    applyRemote((DB, pending) => {
      let changed = false;
      for (const row of rows) {
        const slug = slugById.get(row.plan_id);
        if (!slug) continue;
        const tk = makeTk(slug, row.day_id, row.ex_key);
        const key = `log|${row.date}|${tk}`;
        if (pending[key] && pending[key] >= Date.parse(row.client_updated_at)) continue; // local edit is newer
        if (row.deleted) {
          if (DB.log[row.date]?.[tk]) {
            delete DB.log[row.date][tk];
            if (!Object.keys(DB.log[row.date]).length) delete DB.log[row.date];
            changed = true;
          }
        } else {
          const e: Entry = { w: row.sets?.w ?? [], r: row.sets?.r ?? [] };
          if (JSON.stringify(DB.log[row.date]?.[tk]) !== JSON.stringify(e)) {
            DB.log[row.date] = DB.log[row.date] || {};
            DB.log[row.date][tk] = e;
            changed = true;
          }
        }
      }
      return changed;
    });
    meta.pulledLogs = rows[rows.length - 1].updated_at;
    if (rows.length < 1000) break;
    cursor = meta.pulledLogs;
  }

  cursor = since(meta.pulledBw);
  for (;;) {
    const { data, error } = await client
      .from("body_weights")
      .select("date, kg, deleted, client_updated_at, updated_at")
      .gt("updated_at", cursor)
      .order("updated_at")
      .limit(1000);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as BwRow[];
    if (!rows.length) break;
    applyRemote((DB, pending) => {
      let changed = false;
      for (const row of rows) {
        const key = `bw|${row.date}`;
        if (pending[key] && pending[key] >= Date.parse(row.client_updated_at)) continue;
        if (row.deleted || row.kg == null) {
          if (row.date in DB.bw) {
            delete DB.bw[row.date];
            changed = true;
          }
        } else if (DB.bw[row.date] !== +row.kg) {
          DB.bw[row.date] = +row.kg;
          changed = true;
        }
      }
      return changed;
    });
    meta.pulledBw = rows[rows.length - 1].updated_at;
    if (rows.length < 1000) break;
    cursor = meta.pulledBw;
  }
  writeMeta(uid, meta);
}
