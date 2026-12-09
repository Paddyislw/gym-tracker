import { useRef, type FormEvent, type ReactNode } from "react";
import type { Day, Entry, Item } from "../lib/types.ts";
import { UNIT, entries, judge, latestBW, suggest, track, type Suggestion } from "../lib/progression.ts";
import { fmt, nice } from "../lib/dates.ts";
import { currentUser, getDB, save } from "../lib/store.ts";
import { isReadOnly } from "../lib/mode.ts";
import { getPlan } from "../lib/plan.ts";
import { YouTubeButton } from "../components/YouTubeButton.tsx";

const unitOf = (it: Item) => (it.u == "s" ? " s" : it.u == "m" ? " m" : " reps");

function Mark({ it, r }: { it: Item; r: number | null | undefined }) {
  const rv = +(r as number);
  if (!(rv > 0)) return <span className="mark"></span>;
  if (rv >= it.hi)
    return (
      <span className="mark hit" title="Top of range">
        &#10003;
      </span>
    );
  if (rv >= it.lo)
    return (
      <span className="mark" title="In range">
        &#8226;
      </span>
    );
  return (
    <span className="mark low" title="Below range">
      &#8211;
    </span>
  );
}

function Result({ day, it, e, t }: { day: Day; it: Item; e: Entry; t: Suggestion }) {
  const DB = getDB();
  const tk = track(day, it),
    j = judge(it, e);
  let lastTxt = "";
  if (t.from) {
    const le = DB.log[t.from][tk];
    const ws = [...new Set(le.w.slice(0, it.s).filter(v => +(v as number) > 0))].join("/");
    lastTxt = `Last time (${nice(t.from)}): ${ws ? ws + " " + UNIT[it.ty] + " x " : ""}${le.r
      .slice(0, it.s)
      .filter(v => +(v as number) > 0)
      .join(", ")}`;
  }
  const goal = (
    <>
      Get{" "}
      <b>
        {it.hi}
        {it.u == "s" ? " s" : it.u == "m" ? " m" : " reps"}
      </b>{" "}
      on all {it.s} sets to move up.
    </>
  );
  let now: ReactNode;
  if (j.done) {
    if (j.all && t.light)
      now = j.top ? (
        <span className="up">Passed! Next light day is still {t.light.pct}% of your heavy day.</span>
      ) : (
        `Next light day is ${t.light.pct}% of your heavy day again.`
      );
    else if (j.all) now = j.top ? <span className="up">{j.text}</span> : j.text;
    else
      now = (
        <>
          {j.done} of {it.s} sets logged. {goal}
        </>
      );
  } else now = goal;
  return (
    <div className="result" data-res>
      {lastTxt ? <span>{lastTxt}</span> : <span>First time logging this one.</span>}
      <span>{now}</span>
    </div>
  );
}

function Goal({ it, tw, e, light }: { it: Item; tw: number | null; e: Entry; light?: Suggestion["light"] }) {
  {
    const ws = e.w
      .slice(0, it.s)
      .map(Number)
      .filter(x => x > 0);
    if (ws.length && it.ty != "bw" && it.ty != "time") tw = Math.min(...ws);
  }
  const unit = unitOf(it);
  const r = e.r.slice(0, it.s).map(x => +(x as number) || 0);
  const hasW = it.ty != "bw" && it.ty != "time";
  let next = "";
  if (hasW && light) next = `then next time is ${light.pct}% of your ${light.heavy.d} weight`;
  else if (hasW && tw != null) {
    const nw = it.ty == "help" ? Math.max(0, tw - it.inc) : tw + it.inc;
    next =
      it.ty == "help"
        ? nw == 0
          ? "then try your first unassisted rep"
          : `then next time use ${fmt(nw)} kg help`
        : `then next time use ${fmt(nw)} ${UNIT[it.ty]}`;
  } else if (hasW) next = "once you've picked your weight, the next step appears here";
  else next = "then " + it.next!.charAt(0).toLowerCase() + it.next!.slice(1).replace(/\.$/, "");
  const done = r.filter(v => v >= it.hi).length;
  return (
    <div className="goal" data-goal>
      <span className="lbl">To move up</span>
      <p>
        Hit{" "}
        <b>
          {it.hi}
          {unit}
        </b>{" "}
        on all {it.s} sets
        {hasW && tw != null ? (
          <>
            {" "}
            at{" "}
            <b>
              {fmt(tw)} {UNIT[it.ty]}
            </b>
          </>
        ) : null}
        , {next}.
      </p>
      <div className="pills">
        {Array.from({ length: it.s }, (_, i) => {
          const v = r[i];
          const c = v >= it.hi ? "g hit" : v > 0 ? "g part" : "g";
          return (
            <span className={c} key={i}>
              <b>Set {i + 1}</b>
              {v > 0 ? v + " / " : ""}
              {it.hi}
              {unit}
            </span>
          );
        })}
      </div>
      {done == it.s ? <p className="up">{light ? "Done! Nice work." : "Done! You move up next session."}</p> : null}
    </div>
  );
}

function History({ day, it }: { day: Day; it: Item }) {
  const DB = getDB();
  const tk = track(day, it),
    ds = entries(DB, tk).reverse();
  if (!ds.length) return <p className="note">No sessions logged yet.</p>;
  const pts = ds
    .slice(0, 12)
    .reverse()
    .map(d => {
      const ws = DB.log[d][tk].w.map(Number).filter(x => x > 0);
      return ws.length ? Math.min(...ws) : null;
    })
    .filter((x): x is number => x != null);
  let sp: ReactNode = null;
  if (pts.length > 1) {
    const mn = Math.min(...pts),
      mx = Math.max(...pts),
      W = 300,
      H = 60,
      sx = W / (pts.length - 1),
      sy = (v: number) => (mx == mn ? H / 2 : H - 6 - ((v - mn) / (mx - mn)) * (H - 12));
    sp = (
      <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <polyline
          fill="none"
          stroke="var(--hi)"
          strokeWidth="3"
          vectorEffect="non-scaling-stroke"
          points={pts.map((v, i) => `${i * sx},${sy(v)}`).join(" ")}
        />
      </svg>
    );
  }
  return (
    <>
      {sp}
      {ds.slice(0, 20).map(d => {
        const e = DB.log[d][tk];
        const reps = e.r
          .slice(0, it.s)
          .filter(x => +(x as number) > 0)
          .join(", ");
        const ws = [...new Set(e.w.slice(0, it.s).filter(x => +(x as number) > 0))].join("/");
        return (
          <div className="hrow" key={d}>
            <span>{nice(d)}</span>
            <span>
              {ws ? ws + " " + UNIT[it.ty] + " x " : ""}
              {reps}
            </span>
          </div>
        );
      })}
    </>
  );
}

export function ExerciseCard({
  day,
  it,
  n,
  date,
  onPhoto,
}: {
  day: Day;
  it: Item;
  n: number;
  date: string;
  onPhoto: (base: string, title: string, j: number) => void;
}) {
  const DB = getDB();
  const card = useRef<HTMLElement>(null);
  const x = getPlan().exercises[it.k],
    tk = track(day, it),
    e = DB.log[date]?.[tk] || { w: [], r: [] };
  const heavy = it.light ? getPlan().days.find(d => d.id == it.light!.day) : undefined;
  const t = suggest(DB, day, it, date, heavy),
    tw = t.w;
  const hasW = it.ty != "bw" && it.ty != "time";
  const repTxt = `${it.s} x ${it.lo}-${it.hi}${it.u == "s" ? " s" : it.u == "m" ? " m" : ""}${it.per ? " " + it.per : ""}`;
  let big = repTxt,
    why = "";
  if (hasW) {
    big += tw != null ? ` @ ${fmt(tw)} ${UNIT[it.ty]}` : "";
    if (t.light && tw != null) {
      const L = t.light;
      why =
        `${L.pct}% of ${fmt(L.ref)} kg ` +
        (L.from ? `(your ${L.heavy.d} heavy day, ${nice(L.from)})` : `(your ${L.heavy.d} target)`) +
        `, rounded to ${fmt(tw)} ${UNIT[it.ty]} so it loads with the plates you have. Change it below if you need to.`;
    } else if (tw == null) why = "Pick a weight you can do " + it.hi + " times with " + it.rir + " left, then log it.";
    else if (t.from)
      why = t.j && t.j.top ? `Up from last time (${nice(t.from)}): you passed it.` : `Same as last time (${nice(t.from)}).`;
    else why = "Starting weight from your plan.";
    // net load needs a body weight; signed-in accounts without one skip it
    if (it.ty == "help" && tw != null && (!currentUser() || Object.keys(DB.bw).length))
      why += ` You lift ${fmt(latestBW(DB) - tw)} kg of your body weight.`;
    if (it.ty == "bar" && tw != null && tw > 20) why += ` Plates: ${fmt((tw - 20) / 2)} kg each side.`;
  }
  const unitR = it.u == "s" ? "sec" : it.u == "m" ? "m" : "reps";

  /* logging: same rules as the original input handler */
  const onInput = (ev: FormEvent<HTMLElement>) => {
    const inp = ev.target as HTMLInputElement;
    if (!inp.dataset || !inp.dataset.f || !card.current || isReadOnly()) return;
    const DB = getDB();
    DB.log[date] = DB.log[date] || {};
    const e2 = (DB.log[date][tk] = DB.log[date][tk] || { w: [], r: [] });
    /* keep the shown target weight for sets whose weight box was left as is */
    card.current.querySelectorAll<HTMLInputElement>('input[data-f="w"]').forEach(w => {
      e2.w[+w.dataset.i!] = w.value === "" ? null : +w.value;
    });
    const i = +inp.dataset.i!;
    if (inp.dataset.f == "r") e2.r[i] = inp.value === "" ? null : +inp.value;
    if (inp.dataset.f == "w" && inp.value !== "") {
      card.current.querySelectorAll<HTMLInputElement>('input[data-f="w"]').forEach(w => {
        const k = +w.dataset.i!;
        if (k > i && !((e2.r[k] as number) > 0)) {
          w.value = inp.value;
          e2.w[k] = +inp.value;
        }
      });
    }
    if (!e2.r.some(x => (x as number) > 0) && !e2.w.some(x => x != null && x !== suggest(DB, day, it, date, heavy).w))
      delete DB.log[date][tk];
    if (DB.log[date] && !Object.keys(DB.log[date]).length) delete DB.log[date];
    save(false, [`log|${date}|${tk}`]);
  };

  return (
    <article className="ex" ref={card} data-tk={tk} data-k={it.k} data-day={day.id} data-title={x.n} onInput={onInput}>
      {x.nophoto ? null : (
        <div className={"ph" + (x.tall ? " tall" : "")}>
          {[0, 1].map(j => (
            <div key={j}>
              <img
                src={`images/${x.photo}_${j}.jpg`}
                alt={`${x.n}, ${j ? "finish" : "start"}`}
                loading="lazy"
                onClick={() => onPhoto("images/full/" + x.photo, x.n, j)}
              />
              <span>{j ? "Finish" : "Start"}</span>
            </div>
          ))}
        </div>
      )}
      <div className="exb">
        <div className="exh">
          <span className="num">{n}</span>
          <div className="exn">
            <h2>{x.n}</h2>
            {x.a ? <div className="alias">Your name: {x.a}</div> : null}
          </div>
          <YouTubeButton video={x.yt} query={x.ytq || x.n + " proper form"} />
        </div>
        {x.cap ? <p className="cap">{x.cap}</p> : null}
        <div className="target">
          <span className="lbl">Today's target</span>
          <span className="big">{big}</span>
          <span className="why">{why}</span>
        </div>
        <Goal it={it} tw={t.w} e={e} light={t.light} />
        <dl className="facts">
          <dt>Warm-up</dt>
          <dd>{it.wu}</dd>
          <dt>Effort</dt>
          <dd>Stop with {it.rir} reps left</dd>
          <dt>Rest</dt>
          <dd>{it.rest}</dd>
        </dl>
        <table className="sets">
          <thead>
            <tr>
              <th></th>
              {hasW ? <th>Weight</th> : null}
              <th>{it.u == "s" ? "Seconds" : it.u == "m" ? "Metres" : "Reps"}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: it.s }, (_, i) => (
              <tr key={i}>
                <td>Set {i + 1}</td>
                {hasW ? (
                  <td>
                    <input
                      inputMode="decimal"
                      type="number"
                      step="0.5"
                      min="0"
                      data-f="w"
                      data-i={i}
                      readOnly={isReadOnly()}
                      defaultValue={String(e.w[i] ?? tw ?? "")}
                      aria-label={`Set ${i + 1} weight`}
                    />
                    <span className="u">{UNIT[it.ty]}</span>
                  </td>
                ) : null}
                <td>
                  <input
                    inputMode="numeric"
                    type="number"
                    min="0"
                    data-f="r"
                    data-i={i}
                    readOnly={isReadOnly()}
                    defaultValue={String(e.r[i] ?? "")}
                    placeholder={`${it.lo}-${it.hi}`}
                    aria-label={`Set ${i + 1} ${unitR}`}
                  />
                  <span className="u">{unitR}</span>
                </td>
                <td>
                  <Mark it={it} r={e.r[i]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Result day={day} it={it} e={e} t={t} />
        {it.tip ? <p className="tip">{it.tip}</p> : null}
        {it.swap ? <p className="swap">{it.swap}</p> : null}
        <details className="hist">
          <summary>History</summary>
          <History day={day} it={it} />
        </details>
      </div>
    </article>
  );
}
