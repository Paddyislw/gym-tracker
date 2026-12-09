// Compares the new progression module with the original app's functions on
// random logs: every judge(), target() and weekDone() result must match.
// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../src/lib/progression.ts";

const html = readFileSync(new URL("../scripts/fixtures/legacy-index.html", import.meta.url), "utf8");
const cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); return html.slice(i, j); };
const legacySrc = [
  cut("const I=(", "/* ---------- storage ---------- */"),
  cut("const pad=", "let view="),
  cut("function entries(", "function toast("),
  "let view={day:0,date:''};",
  cut("function weekDone(", "function renderNav("),
].join("\n");
const legacy = new Function("DB", `${legacySrc}\nreturn {PLAN,judge,target,entries,latestBW,weekDone:(day,date)=>{view.date=date;return weekDone(day)}};`);
const plan = JSON.parse(readFileSync(new URL("../src/plans/paddy-v1.json", import.meta.url), "utf8"));

let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)];

function randomDB() {
  const DB = { log: {}, bw: {} };
  const start = new Date(2026, 8, 1);
  for (let n = 0; n < 70; n++) {
    const d = new Date(start); d.setDate(start.getDate() + n);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (rnd() < 0.2) DB.bw[date] = Math.round((110 + rnd() * 8) * 10) / 10;
    const day = plan.days.find(p => p.id === d.getDay());
    if (!day.items.length || rnd() < 0.15) continue;
    DB.log[date] = {};
    for (const it of day.items) {
      if (rnd() < 0.1) continue;
      const base = it.w ?? 20;
      const w = [], r = [];
      for (let i = 0; i < it.s; i++) {
        w[i] = rnd() < 0.1 ? null : base + pick([-5, 0, 0, 0, 2.5, 5]);
        r[i] = rnd() < 0.1 ? null : Math.max(0, Math.round(it.lo - 2 + rnd() * (it.hi - it.lo + 4)));
      }
      if (rnd() < 0.3) for (let i = 0; i < it.s; i++) r[i] = it.hi; // force move-ups
      DB.log[date][`${day.id}:${it.k}`] = { w, r };
    }
  }
  return DB;
}

test("progression matches the original app on random logs", () => {
  let checks = 0;
  for (let round = 0; round < 25; round++) {
    const DB = randomDB();
    const L = legacy(DB);
    assert.equal(P.latestBW(DB), L.latestBW());
    const dates = Object.keys(DB.log).concat(["2026-12-31", "2026-09-01"]);
    for (const day of plan.days) for (const it of day.items) {
      const tk = P.track(day, it);
      assert.deepEqual(P.entries(DB, tk), L.entries(tk));
      for (const date of dates) {
        assert.deepEqual(P.target(DB, day, it, date), L.target(day, it, date), `${date} ${tk}`);
        const e = DB.log[date]?.[tk];
        if (e) assert.deepEqual(P.judge(it, e), L.judge(it, e));
        checks++;
      }
    }
    for (const day of plan.days) for (const date of dates.slice(0, 10))
      assert.equal(P.weekDone(DB, day, date), L.weekDone(day, date));
  }
  console.log(`${checks} target checks matched`);
});

test("plan items are the original PLAN items", () => {
  const L = legacy({ log: {}, bw: {} });
  L.PLAN.forEach((d, i) => d.items.forEach((it, j) => {
    const { lift, light, ...rest } = plan.days[i].items[j];
    assert.deepEqual(rest, JSON.parse(JSON.stringify(it)));
  }));
});

test("another plan keeps its own history and starts from the last weight used", () => {
  const DB = { log: { "2026-12-01": { "2:bench": { w: [62.5, 62.5, 62.5], r: [8, 7, 7] } } }, bw: {} };
  const day = { ...plan.days.find(d => d.id === 2), tkPrefix: "other-v1/" };
  const bench = day.items.find(i => i.k === "bench");
  assert.equal(P.track(day, bench), "other-v1/2:bench");
  assert.deepEqual(P.target(DB, day, bench, "2026-12-04"), { w: 62.5, from: null });
  // once logged in the new plan, its own history is used
  DB.log["2026-12-04"] = { "other-v1/2:bench": { w: [62.5, 62.5, 62.5], r: [8, 8, 8] } };
  assert.equal(P.target(DB, day, bench, "2026-12-08").w, 67.5);
  // Paddy Workout V1 itself is untouched by the other plan's log
  const v1 = plan.days.find(d => d.id === 2);
  assert.equal(P.target(DB, v1, bench, "2026-12-08").w, 62.5);
  assert.equal(P.weekDone(DB, v1, "2026-12-04"), true);
  assert.equal(P.weekDone(DB, day, "2026-12-01"), false);
});
