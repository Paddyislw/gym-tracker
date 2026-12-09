// Light day suggestion: pct% of the latest heavy day weight, rounded to what the gym can load.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../src/lib/progression.ts";

const plan = JSON.parse(readFileSync(new URL("../src/plans/paddy-v1.json", import.meta.url), "utf8"));
const day = id => plan.days.find(d => d.id === id);
const item = (id, k) => day(id).items.find(i => i.k === k);
const heavy = day(2), light = day(5);

test("loadable rounds to the gym's plates (smallest 2.5 kg, no 1.25 kg)", () => {
  const bar = item(5, "bench"), db = item(5, "incline"), mach = item(5, "pec");
  assert.equal(P.loadable(bar, 55.25), 55);
  assert.equal(P.loadable(bar, 51), 50);
  assert.equal(P.loadable(bar, 53), 55);
  assert.equal(P.loadable(bar, 12), 20); // never below the empty bar
  assert.equal(P.loadable(db, 17), 17.5);
  assert.equal(P.loadable(db, 21.25), 22.5);
  assert.equal(P.loadable(mach, 29.75), 30);
});

test("only Friday bench and incline are light versions of Tuesday", () => {
  const lights = plan.days.flatMap(d => d.items.filter(i => i.light).map(i => `${d.id}:${i.k}`));
  assert.deepEqual(lights, ["5:bench", "5:incline"]);
});

test("65 kg heavy bench gives 55 kg on light day", () => {
  const DB = { log: { "2026-12-08": { "2:bench": { w: [65, 65, 65], r: [6, 6, 5] } } }, bw: {} };
  const s = P.suggest(DB, light, item(5, "bench"), "2026-12-11", heavy);
  assert.equal(s.w, 55);
  assert.deepEqual({ pct: s.light.pct, ref: s.light.ref, from: s.light.from }, { pct: 85, ref: 65, from: "2026-12-08" });
});

test("uses the most recent heavy session before the date, and its lightest working set", () => {
  const DB = {
    log: {
      "2026-12-01": { "2:bench": { w: [60, 60, 60], r: [8, 8, 8] } },
      "2026-12-08": { "2:bench": { w: [70, 70, 67.5], r: [5, 5, 5] } },
      "2026-12-15": { "2:bench": { w: [80, 80, 80], r: [5, 5, 5] } },
    },
    bw: {},
  };
  assert.equal(P.suggest(DB, light, item(5, "bench"), "2026-12-11", heavy).w, 55); // 85% of 67.5 = 57.4
  assert.equal(P.suggest(DB, light, item(5, "bench"), "2026-12-04", heavy).w, 50); // 85% of 60 = 51
});

test("no heavy log yet: 85% of the heavy day's target", () => {
  const DB = { log: {}, bw: {} };
  const b = P.suggest(DB, light, item(5, "bench"), "2026-12-11", heavy);
  assert.equal(b.w, 50); // 85% of 60
  assert.equal(b.light.from, null);
  assert.equal(P.suggest(DB, light, item(5, "incline"), "2026-12-11", heavy).w, 17.5); // 85% of 20
});

test("items that are not light keep the normal target", () => {
  const DB = { log: {}, bw: {} };
  const it = item(5, "pec");
  assert.deepEqual(P.suggest(DB, light, it, "2026-12-11", heavy), P.target(DB, light, it, "2026-12-11"));
});
