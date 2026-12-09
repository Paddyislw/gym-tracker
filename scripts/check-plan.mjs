// Checks src/plans/paddy-v1.json against the constants in the original app,
// field by field. Exits non-zero on any difference.
// Usage: node scripts/check-plan.mjs [path/to/legacy/index.html] [plan.json]
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { loadLegacy } from "./extract-plan.mjs";

const L = loadLegacy(process.argv[2] || "scripts/fixtures/legacy-index.html");
const P = JSON.parse(readFileSync(process.argv[3] || "src/plans/paddy-v1.json", "utf8"));
let bad = 0;
const eq = (what, a, b) => {
  // JSON drops undefined and turns null into null; compare through JSON
  const j = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const ja = j(a), jb = j(b);
  if (!isDeepStrictEqual(ja, jb)) { bad++; console.error("DIFF", what, JSON.stringify(ja), "!=", JSON.stringify(jb)); }
};

eq("day count", P.days.length, L.PLAN.length);
L.PLAN.forEach((d, i) => {
  const p = P.days[i];
  for (const f of ["id", "d", "t", "sub"]) eq(`day ${d.id}.${f}`, p[f], d[f]);
  eq(`day ${d.id} warmup`, p.warmup, L.DAYWU[d.id] || null);
  eq(`day ${d.id} item count`, p.items.length, d.items.length);
  d.items.forEach((it, j) => {
    const { lift, light, ...rest } = p.items[j];
    eq(`day ${d.id} item ${j} (${it.k})`, rest, it);
  });
});
for (const [k, x] of Object.entries(L.EX)) {
  const { photo, yt, ytq, ...rest } = P.exercises[k] || {};
  eq(`exercise ${k}`, rest, x);
  eq(`exercise ${k} photo`, photo, x.nophoto ? undefined : k);
  eq(`exercise ${k} video`, yt, L.YV[k]);
  eq(`exercise ${k} search`, ytq, L.YQ[k]);
}
eq("exercise keys", Object.keys(P.exercises).sort(), Object.keys(L.EX).sort());
for (const [key, w] of Object.entries(L.WU)) {
  const p = P.warmups[key];
  for (const f of ["t", "days", "min", "first"]) eq(`warmup ${key}.${f}`, p[f], w[f]);
  eq(`warmup ${key} steps`, p.steps.length, w.steps.length);
  w.steps.forEach((s, j) => {
    const { yt, ...rest } = p.steps[j];
    eq(`warmup ${key} step ${j}`, rest, s);
    eq(`warmup ${key} step ${j} video`, yt, L.YV[s.i]);
  });
}
eq("units", P.units, L.UNIT);
// every photo referenced exists
import { existsSync } from "node:fs";
const imgRoot = process.argv[4] || "images";
for (const x of Object.values(P.exercises)) if (x.photo) for (const j of [0, 1]) {
  if (!existsSync(`${imgRoot}/${x.photo}_${j}.jpg`)) { bad++; console.error("MISSING photo", x.photo, j); }
}
for (const w of Object.values(P.warmups)) for (const s of w.steps) for (const j of [0, 1]) {
  if (!existsSync(`${imgRoot}/wu/${s.i}_${j}.jpg`)) { bad++; console.error("MISSING warm-up photo", s.i, j); }
}
const items = P.days.reduce((a, d) => a + d.items.length, 0);
console.log(bad ? `${bad} differences` : `OK: ${P.days.length} days, ${items} items, ${Object.keys(P.exercises).length} exercises, ${Object.keys(P.warmups).length} warm-ups match`);
process.exit(bad ? 1 : 0);
