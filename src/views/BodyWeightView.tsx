import { useRef } from "react";
import { getDB, save, toast } from "../lib/store.ts";
import { fmt, nice, today } from "../lib/dates.ts";
import { isReadOnly } from "../lib/mode.ts";

export function BodyWeightView() {
  const DB = getDB();
  const dRef = useRef<HTMLInputElement>(null),
    vRef = useRef<HTMLInputElement>(null);
  const ks = Object.keys(DB.bw).sort().reverse();
  const ro = isReadOnly();
  let trend = null;
  if (ks.length > 1) {
    const a = DB.bw[ks[0]],
      b = DB.bw[ks[ks.length - 1]];
    trend = (
      <p className="note">
        {fmt(b - a)} kg down since {nice(ks[ks.length - 1])}.
      </p>
    );
  }
  const onSave = () => {
    const d = dRef.current!.value,
      v = +vRef.current!.value;
    if (d && v > 0) {
      DB.bw[d] = v;
      save(true, [`bw|${d}`]);
      toast("Saved");
    }
  };
  return (
    <>
      <div className="dayhead">
        <div>
          <h1>Body weight</h1>
          <p>Weigh in the morning, a few times a week. Watch the weekly average, not single days.</p>
        </div>
      </div>
      {ro ? (
        <div className="panel">
          <p className="note">Sign in to record your body weight.</p>
        </div>
      ) : (
      <div className="panel">
        <div className="row">
          <label>
            Date
            <input type="date" id="bwd" ref={dRef} defaultValue={today} max={today} />
          </label>
          <label>
            Weight (kg)
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              id="bwv"
              ref={vRef}
              defaultValue={ks.length ? DB.bw[ks[0]] : ""}
            />
          </label>
          <button className="btn" type="button" id="bwsave" onClick={onSave}>
            Save
          </button>
        </div>
        <p className="note">Used for your pull-up net load. Your target is about 0.5 to 1.0 kg down per week.</p>
        {trend}
      </div>
      )}
      <div className="panel">
        <h2>Entries</h2>
        {ks.length ? (
          ks.map(k => (
            <div className="hrow" key={k}>
              <span>{nice(k)}</span>
              <span>
                {fmt(DB.bw[k])} kg{" "}
                {ro ? null : <button
                  type="button"
                  className="btn alt"
                  data-del={k}
                  style={{ minHeight: 32, padding: "0 10px", marginLeft: 8 }}
                  onClick={() => {
                    delete DB.bw[k];
                    save(true, [`bw|${k}`]);
                  }}
                >
                  Delete
                </button>}
              </span>
            </div>
          ))
        ) : (
          <p className="note">No entries yet.</p>
        )}
      </div>
    </>
  );
}
