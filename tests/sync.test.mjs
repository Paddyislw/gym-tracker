// Offline sync: push and pull against an in-memory stand-in for Supabase that
// follows the same rules as the database (upsert on the primary key, an older
// edit never overwrites a newer one, server sets updated_at).
// Run: node --test tests/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/* ---- browser stand-ins ---- */
const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: k => mem.delete(k),
};
globalThis.document = { activeElement: null, addEventListener() {}, visibilityState: "visible" };
globalThis.window = { setTimeout, clearTimeout, setInterval, addEventListener() {} };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });

const store = await import("../src/lib/store.ts");
const { push, pull, parseTk, makeTk } = await import("../src/lib/sync.ts");

/* ---- fake server ---- */
let clock = Date.parse("2026-12-07T10:00:00Z");
const tick = () => new Date((clock += 1000)).toISOString();
function fakeServer() {
  const tables = { workout_logs: new Map(), body_weights: new Map() };
  const pk = { workout_logs: r => [r.user_id, r.date, r.plan_id, r.day_id, r.ex_key].join("|"), body_weights: r => [r.user_id, r.date].join("|") };
  let failNext = false;
  const client = {
    failNext() { failNext = true; },
    tables,
    from(t) {
      return {
        upsert(rows) {
          if (failNext) { failNext = false; return Promise.resolve({ error: { message: "network down" } }); }
          for (const r of rows) {
            const k = pk[t](r), old = tables[t].get(k);
            if (old && r.client_updated_at < old.client_updated_at) continue; // keep_newer trigger
            tables[t].set(k, { ...JSON.parse(JSON.stringify(r)), updated_at: tick() });
          }
          return Promise.resolve({ error: null });
        },
        select() {
          const q = { gtv: null, n: 1000 };
          const chain = {
            gt(_c, v) { q.gtv = v; return chain; },
            order() { return chain; },
            limit(n) {
              q.n = n;
              const data = [...tables[t].values()].filter(r => r.updated_at > q.gtv).sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, q.n);
              return Promise.resolve({ data: JSON.parse(JSON.stringify(data)), error: null });
            },
          };
          return chain;
        },
      };
    },
  };
  return client;
}

const planJson = JSON.parse(readFileSync(new URL("../src/plans/paddy-v1.json", import.meta.url), "utf8"));
const plans = [{ id: "plan-1", slug: "paddy-v1", name: planJson.name, version: 1, data: planJson }];
const UID = "user-a";

function newDevice() {
  // forget everything this "phone" knew about the account
  for (const k of [...mem.keys()]) if (k.startsWith("gymtracker.u.")) mem.delete(k);
  store.switchAccount(null);
  store.switchAccount(UID);
}
function edit(date, tk, entry) {
  const DB = store.getDB();
  DB.log[date] = DB.log[date] || {};
  if (entry) DB.log[date][tk] = entry; else { delete DB.log[date][tk]; if (!Object.keys(DB.log[date]).length) delete DB.log[date]; }
  store.save(false, [`log|${date}|${tk}`]);
}
let now = Date.parse("2026-12-07T09:00:00Z");
Date.now = () => (now += 1000);

test("track keys", () => {
  assert.deepEqual(parseTk("2:bench"), { slug: "paddy-v1", dayId: 2, exKey: "bench" });
  assert.deepEqual(parseTk("other-v2/3:dead"), { slug: "other-v2", dayId: 3, exKey: "dead" });
  assert.equal(makeTk("paddy-v1", 2, "bench"), "2:bench");
  assert.equal(makeTk("other-v2", 3, "dead"), "other-v2/3:dead");
});

test("offline edits are kept until the server accepts them, then reach a new device", async () => {
  const server = fakeServer();
  newDevice();
  edit("2026-12-01", "2:bench", { w: [60, 60, 60], r: [8, 8, 7] });
  edit("2026-12-01", "2:incline", { w: [20, 20, 20], r: [10, 9, 9] });
  const DB = store.getDB(); DB.bw["2026-12-01"] = 115.2; store.save(false, ["bw|2026-12-01"]);
  assert.equal(store.outboxCount(), 3);

  server.failNext();
  await assert.rejects(push(server, UID, plans), /network down/);
  assert.equal(store.outboxCount(), 3, "nothing lost when the push fails");

  await push(server, UID, plans);
  assert.equal(store.outboxCount(), 0);
  const row = [...server.tables.workout_logs.values()].find(r => r.ex_key === "bench");
  assert.deepEqual(row.spec, { s: 3, lo: 5, hi: 8, inc: 5, ty: "bar" });
  assert.equal(row.lift, "bench");
  assert.equal(row.day_id, 2);
  assert.equal(row.plan_id, "plan-1");

  const before = JSON.stringify(store.getDB());
  newDevice();
  assert.equal(Object.keys(store.getDB().log).length, 0);
  await pull(server, UID, plans);
  assert.equal(JSON.stringify(store.getDB()), before, "new device gets exactly the same data");
});

test("deletes reach other devices, newer edits win, edits made during a push stay queued", async () => {
  const server = fakeServer();
  newDevice();
  edit("2026-12-02", "3:dead", { w: [105, 105, 105], r: [5, 5, 5] });
  edit("2026-12-02", "3:legc", { w: [40, 40, 40], r: [12, 12, 12] });
  await push(server, UID, plans);
  const phoneA = JSON.parse(JSON.stringify(store.getDB()));

  // phone B: deletes legc and changes dead
  newDevice();
  await pull(server, UID, plans);
  edit("2026-12-02", "3:legc", null);
  edit("2026-12-02", "3:dead", { w: [110, 110, 110], r: [5, 5, 4] });
  await push(server, UID, plans);
  const phoneB = JSON.stringify(store.getDB());

  // phone A comes back with an OLDER offline edit to dead (made before B's)
  newDevice();
  mem.set("gymtracker.u." + UID, JSON.stringify(phoneA));
  store.switchAccount(null); store.switchAccount(UID);
  const DB = store.getDB();
  DB.log["2026-12-02"]["3:dead"] = { w: [100, 100, 100], r: [5, 5, 5] };
  mem.set("gymtracker.u." + UID + ".outbox", JSON.stringify({ "log|2026-12-02|3:dead": Date.parse("2026-12-07T08:00:00Z") }));
  mem.set("gymtracker.u." + UID, JSON.stringify(DB));
  store.switchAccount(null); store.switchAccount(UID);
  await push(server, UID, plans);
  await pull(server, UID, plans);
  assert.equal(JSON.stringify(store.getDB()), phoneB, "phone A ends up with B's newer edit and B's delete");

  // an edit made while a push is in flight stays in the outbox
  edit("2026-12-03", "4:tbar", { w: [40], r: [10] });
  const p = push(server, UID, plans);
  edit("2026-12-03", "4:tbar", { w: [40, 40], r: [10, 10] });
  await p;
  assert.equal(store.outboxCount(), 1, "the newer edit is still queued");
  await push(server, UID, plans);
  assert.equal(store.outboxCount(), 0);
  const row = [...server.tables.workout_logs.values()].find(r => r.ex_key === "tbar");
  assert.deepEqual(row.sets, { w: [40, 40], r: [10, 10] });
});

test("a local edit not yet sent is not overwritten by an older server copy", async () => {
  const server = fakeServer();
  newDevice();
  edit("2026-12-04", "5:pec", { w: [35], r: [12] });
  await push(server, UID, plans);
  edit("2026-12-04", "5:pec", { w: [35, 35], r: [12, 13] }); // not pushed yet
  mem.delete("gymtracker.u." + UID + ".sync"); // force a full re-pull
  await pull(server, UID, plans);
  assert.deepEqual(store.getDB().log["2026-12-04"]["5:pec"], { w: [35, 35], r: [12, 13] });
  assert.equal(store.outboxCount(), 1);
});

test("import copies the signed-out log into the account and queues every entry", () => {
  newDevice();
  const legacy = { log: { "2026-11-30": { "1:assist": { w: [70, 70, 70], r: [10, 10, 10] } } }, bw: { "2026-11-30": 115 } };
  mem.set("gymtracker.v1", JSON.stringify(legacy));
  const n = store.mergeIn(store.legacyData());
  assert.equal(n, 2);
  assert.equal(store.outboxCount(), 2);
  assert.equal(mem.get("gymtracker.v1"), JSON.stringify(legacy), "the original data is untouched");
  assert.equal(store.mergeIn(store.legacyData()), 0, "importing twice changes nothing");
});
