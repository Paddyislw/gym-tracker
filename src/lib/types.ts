export type ItemType = "kg" | "bar" | "db" | "help" | "bw" | "time";

export interface Item {
  k: string;
  s: number;
  lo: number;
  hi: number;
  w: number | null;
  inc: number;
  ty: ItemType;
  wu: string;
  rir: string;
  rest: string;
  u: string;
  per?: string;
  tip?: string;
  swap?: string;
  next?: string;
  lift?: string;
  /** Light version of a lift: suggest `pct`% of the weight from the same exercise on plan day `day`. */
  light?: { day: number; pct: number };
}

export interface Day {
  id: number;
  weekday: number;
  d: string;
  t: string;
  sub: string;
  warmup: string | null;
  items: Item[];
  /** "slug/" for plans other than Paddy Workout V1, so their logs stay separate */
  tkPrefix?: string;
}

export interface Exercise {
  n: string;
  a?: string;
  cap?: string;
  tall?: number;
  nophoto?: number;
  photo?: string;
  yt?: string;
  ytq?: string;
}

export interface WarmStep {
  i: string;
  n: string;
  dose: string;
  how: string;
  why: string;
  yt?: string;
}

export interface Warmup {
  t: string;
  days: string;
  min: string;
  first: string;
  steps: WarmStep[];
}

export interface Plan {
  slug: string;
  name: string;
  version: number;
  order: number[];
  units: Record<string, string>;
  text: { cardio: string; finish: string; restTitle: string; rest: string };
  days: Day[];
  exercises: Record<string, Exercise>;
  warmups: Record<string, Warmup>;
}

/** One exercise on one date: weights and reps per set, as the original app stored them. */
export interface Entry {
  w: (number | null)[];
  r: (number | null)[];
}

/** The localStorage shape, unchanged from the original app (key gymtracker.v1). */
export interface Data {
  log: Record<string, Record<string, Entry>>;
  bw: Record<string, number>;
  [extra: string]: unknown;
}

export type View = number | "bw" | "data" | "board" | "settings" | `wu-${string}`;
