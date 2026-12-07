import paddyV1 from "../plans/paddy-v1.json";
import type { Day, Plan } from "./types.ts";
import { DEFAULT_PLAN } from "./config.ts";
import { getAccount } from "./account.ts";

/** Paddy Workout V1, bundled with the app so it works before sign-in and offline. */
export const defaultPlan = paddyV1 as unknown as Plan;

const cache = new Map<string, Plan>();

/** The plan the signed-in person follows; Paddy Workout V1 otherwise.
 *  Days of other plans carry a track prefix ("slug/") so their logs never
 *  mix with Paddy Workout V1's. */
export function getPlan(): Plan {
  const { uid, profile, plans } = getAccount();
  if (!uid || !profile?.plan_id) return defaultPlan;
  const row = plans.find(p => p.id === profile.plan_id);
  if (!row || row.slug === DEFAULT_PLAN) return defaultPlan;
  const key = `${row.id}|${row.version}`;
  let p = cache.get(key);
  if (!p) {
    p = {
      ...(row.data as Omit<Plan, "slug" | "name" | "version">),
      slug: row.slug,
      name: row.name,
      version: row.version,
      days: row.data.days.map(d => ({ ...d, tkPrefix: row.slug + "/" })),
    } as Plan;
    cache.set(key, p);
  }
  return p;
}

export const findDay = (id: number): Day => {
  const p = getPlan();
  return p.days.find(d => d.id == id) ?? p.days.find(d => d.id == p.order[0]) ?? p.days[0];
};

/** Warm-up sidebar entries: short name and the days that use it. */
export function warmupList(): [string, string, string][] {
  const p = getPlan();
  return Object.keys(p.warmups).map(k => [
    k,
    p.warmups[k].t.replace(/ warm-up$/i, ""),
    p.order
      .map(id => p.days.find(d => d.id === id)!)
      .filter(d => d.warmup === k)
      .map(d => d.d.slice(0, 3))
      .join(", "),
  ]);
}
