// Builds src/plans/paddy-v1.json from the PLAN, EX, YQ, YV, WU and DAYWU
// constants in the original single-file app (index.html).
// Usage: node scripts/extract-plan.mjs [path/to/index.html] [out.json]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const src = process.argv[2] || "scripts/fixtures/legacy-index.html";
const out = process.argv[3] || "src/plans/paddy-v1.json";

export function loadLegacy(file) {
  const html = readFileSync(file, "utf8");
  const cut = (from, to) => {
    const a = html.indexOf(from), b = html.indexOf(to, a);
    if (a < 0 || b < 0) throw new Error("marker not found: " + from);
    return html.slice(a, b);
  };
  const lib = cut("const YQ=", "const yt=");
  const yv = cut("const YV=", "const ytBtn=");
  const plan = cut("const EX=", "/* ---------- storage ---------- */");
  const wu = cut("const W=(", "function renderWU");
  const code = `${lib}\n${yv}\n${plan}\n${wu}\nreturn {YQ,YV,EX,PLAN,UNIT,WU,DAYWU};`;
  return new Function(code)();
}

const LIFT = { bench: "bench", squat: "squat", dead: "deadlift", bor: "row" };

export function buildPlan(L) {
  const exercises = {};
  for (const [k, x] of Object.entries(L.EX)) {
    exercises[k] = { ...x };
    if (!x.nophoto) exercises[k].photo = k;
    if (L.YV[k]) exercises[k].yt = L.YV[k];
    if (L.YQ[k]) exercises[k].ytq = L.YQ[k];
  }
  const warmups = {};
  for (const [key, w] of Object.entries(L.WU)) {
    warmups[key] = {
      ...w,
      steps: w.steps.map(s => (L.YV[s.i] ? { ...s, yt: L.YV[s.i] } : { ...s })),
    };
  }
  const days = L.PLAN.map(d => ({
    id: d.id,
    weekday: d.id,
    d: d.d,
    t: d.t,
    sub: d.sub,
    warmup: L.DAYWU[d.id] || null,
    items: d.items.map(it => (LIFT[it.k] ? { ...it, lift: LIFT[it.k] } : { ...it })),
  }));
  return {
    slug: "paddy-v1",
    name: "Paddy Workout V1",
    version: 1,
    order: [1, 2, 3, 4, 5, 6, 0],
    units: L.UNIT,
    text: {
      cardio: "Then 12 min incline walk",
      finish: "12 minutes of incline walking, plus casual basketball if you like.",
      restTitle: "Rest day",
      rest: "No weights today. Take an easy 30 to 45 minute walk at a pace where you can still talk.",
    },
    days,
    exercises,
    warmups,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const plan = buildPlan(loadLegacy(src));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(plan, null, 1) + "\n");
  console.log(`wrote ${out}: ${plan.days.length} days, ${plan.days.reduce((a, d) => a + d.items.length, 0)} items, ${Object.keys(plan.exercises).length} exercises`);
}
