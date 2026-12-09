// Progression rules, moved unchanged from the original index.html.
// The next weight is based on what was actually logged; you move up when
// every set reaches the top of the rep range.
import type { Data, Day, Entry, Item } from "./types.ts";
import { fmt, parse, ymd } from "./dates.ts";

export const UNIT: Record<string, string> = { kg: "kg", bar: "kg", db: "kg", help: "kg help", bw: "", time: "" };

export const track = (day: Day, it: Item) => (day.tkPrefix ?? "") + day.id + ":" + it.k;

export function entries(DB: Data, tk: string): string[] {
  return Object.keys(DB.log)
    .filter(d => DB.log[d][tk] && DB.log[d][tk].r.some(x => (x as number) > 0))
    .sort();
}

export interface Judgement {
  done: number;
  all: boolean;
  top: boolean;
  w: number | null;
  next: number | null;
  text: string;
}

export function judge(it: Item, e: Entry): Judgement {
  const r = e.r.slice(0, it.s).map(x => +(x as number) || 0),
    done = r.filter(x => x > 0).length;
  const ws = e.w.slice(0, it.s).map(x => +(x as number)).filter(x => x > 0);
  const w = ws.length ? Math.min(...ws) : null;
  const all = done >= it.s,
    top = all && r.every(x => x >= it.hi);
  let next: number | null = w,
    text = "";
  if (it.ty == "time" || it.ty == "bw") {
    text = top
      ? `All sets hit ${it.hi}${it.u == "s" ? " s" : ""}. Next: ${it.next}`
      : `Aim for ${it.hi}${it.u == "s" ? " s" : " reps"} on every set.`;
    return { done, all, top, w, next: null, text };
  }
  if (w == null) return { done, all, top, w, next: null, text: "" };
  if (top) {
    next = it.ty == "help" ? Math.max(0, w - it.inc) : w + it.inc;
    text =
      it.ty == "help" && next == 0
        ? "Passed! Try your first unassisted pull-up."
        : `Passed! Next time: ${fmt(next)} ${UNIT[it.ty]}.`;
  } else if (all) {
    text = `Stay at ${fmt(w)} ${UNIT[it.ty]} next time and beat these reps.`;
  }
  return { done, all, top, w, next, text };
}

export interface Target {
  w: number | null;
  from: string | null;
  j?: Judgement;
}

/** Weight to use on `date`, from the latest session before it. */
export function target(DB: Data, day: Day, it: Item, date: string): Target {
  const tk = track(day, it),
    prev = entries(DB, tk).filter(d => d < date);
  if (!prev.length) {
    // A plan other than Paddy Workout V1 with no history for this exercise yet:
    // start from the weight last used for the same exercise in any plan, so
    // switching plans doesn't reset your weights.
    if (day.tkPrefix && it.ty != "bw" && it.ty != "time") {
      const w = lastWeightAnyPlan(DB, it.k, date);
      if (w != null) return { w, from: null };
    }
    return { w: it.w, from: null };
  }
  const last = prev[prev.length - 1],
    j = judge(it, DB.log[last][tk]);
  return { w: j.next ?? j.w ?? it.w, from: last, j };
}

/** The gym's smallest plate. There are no 1.25 kg plates, so a barbell goes up 5 kg at a time. */
export const PLATE = 2.5;
export const BAR = 20;

/** Round to the nearest weight the gym can actually load. */
export function loadable(it: Item, w: number): number {
  if (it.ty == "bar") {
    const pair = 2 * PLATE; // plates go on both sides
    return Math.max(BAR, BAR + Math.round((w - BAR) / pair) * pair);
  }
  // dumbbells come in 2.5 kg steps; machines move in the item's own step
  const step = it.ty == "db" || !(it.inc > 0) ? PLATE : it.inc;
  return Math.max(step, Math.round(w / step) * step);
}

export interface LightInfo {
  pct: number;
  /** heavy day weight the suggestion is based on */
  ref: number;
  /** date of that heavy session, or null when it came from the heavy day's target */
  from: string | null;
  heavy: Day;
}

export interface Suggestion extends Target {
  light?: LightInfo;
}

/** Today's weight. On a light day (item.light) it is pct% of the most recent
 *  heavy day weight for the same exercise, rounded to a loadable weight;
 *  everything else uses target(). `heavy` is the plan day item.light points to. */
export function suggest(DB: Data, day: Day, it: Item, date: string, heavy?: Day): Suggestion {
  const base = target(DB, day, it, date);
  if (!it.light || !heavy || it.ty == "bw" || it.ty == "time" || it.ty == "help") return base;
  const hit = heavy.items.find(x => x.k == it.k);
  if (!hit) return base;
  const prev = entries(DB, track(heavy, hit)).filter(d => d <= date);
  let ref: number | null = null,
    from: string | null = null;
  if (prev.length) {
    from = prev[prev.length - 1];
    const ws = DB.log[from][track(heavy, hit)].w
      .slice(0, hit.s)
      .map(x => +(x as number))
      .filter(x => x > 0);
    if (ws.length) ref = Math.min(...ws);
    else from = null;
  }
  if (ref == null) ref = target(DB, heavy, hit, date).w;
  if (ref == null) return base;
  const pct = it.light.pct;
  return { ...base, w: loadable(it, (ref * pct) / 100), light: { pct, ref, from, heavy } };
}

function lastWeightAnyPlan(DB: Data, k: string, date: string): number | null {
  const dates = Object.keys(DB.log)
    .filter(d => d < date)
    .sort()
    .reverse();
  for (const d of dates)
    for (const [tk, e] of Object.entries(DB.log[d])) {
      if (!tk.endsWith(":" + k) || !e.r.some(x => (x as number) > 0)) continue;
      const ws = e.w.map(x => +(x as number)).filter(x => x > 0);
      if (ws.length) return Math.min(...ws);
    }
  return null;
}

export function latestBW(DB: Data): number {
  const k = Object.keys(DB.bw).sort();
  return k.length ? DB.bw[k[k.length - 1]] : 117;
}

/** Was this plan day trained in the Monday-to-Sunday week that contains `date`? */
export function weekDone(DB: Data, day: Day, date: string): boolean {
  const now = parse(date),
    start = new Date(now);
  start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const s = ymd(start),
    e = new Date(start);
  e.setDate(start.getDate() + 6);
  const en = ymd(e);
  return Object.keys(DB.log).some(
    d =>
      d >= s &&
      d <= en &&
      parse(d).getDay() == day.id &&
      Object.keys(DB.log[d]).some(
        k => k.startsWith((day.tkPrefix ?? "") + day.id + ":") && DB.log[d][k].r.some(x => (x as number) > 0),
      ),
  );
}
