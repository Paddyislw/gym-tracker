import type { View } from "../lib/types.ts";
import { findDay, plan } from "../lib/plan.ts";
import { getDB } from "../lib/store.ts";
import { weekDone } from "../lib/progression.ts";

const WARMUPS: [string, string, string][] = [
  ["push", "Push", "Tue, Fri"],
  ["pull", "Pull", "Mon, Thu"],
  ["legs", "Legs + core", "Wed, Sat"],
];

export function Sidebar({ view, date, go }: { view: View; date: string; go: (v: View) => void }) {
  const td = new Date().getDay();
  const DB = getDB();
  return (
    <nav className="nav" id="nav">
      <div className="grp">This week</div>
      {plan.order.map(id => {
        const d = findDay(id);
        return (
          <button type="button" key={id} data-v={id} aria-current={view === id} onClick={() => go(id)}>
            <span className="dn">{d.d.slice(0, 3)}</span>
            <span>
              <span className="dt">{d.t}</span>
              <br />
              <span className="ds">{d.sub}</span>
            </span>
            {id == td ? (
              <span className="today">Today</span>
            ) : weekDone(DB, d, date) ? (
              <span className="done" title="Done this week"></span>
            ) : (
              <span></span>
            )}
          </button>
        );
      })}
      <div className="navsep"></div>
      <div className="grp">Warm-up</div>
      {WARMUPS.map(([k, t, s]) => (
        <button
          type="button"
          key={k}
          data-v={"wu-" + k}
          aria-current={view === "wu-" + k}
          onClick={() => go(`wu-${k}`)}
        >
          <span className="dn">&#9675;</span>
          <span>
            <span className="dt">{t}</span>
            <br />
            <span className="ds">{s}</span>
          </span>
          <span></span>
        </button>
      ))}
      <div className="navsep"></div>
      <div className="grp">Tools</div>
      <button type="button" data-v="bw" aria-current={view === "bw"} onClick={() => go("bw")}>
        <span className="dn">kg</span>
        <span className="dt">Body weight</span>
        <span></span>
      </button>
      <button type="button" data-v="data" aria-current={view === "data"} onClick={() => go("data")}>
        <span className="dn">&#8635;</span>
        <span className="dt">Backup and restore</span>
        <span></span>
      </button>
    </nav>
  );
}
