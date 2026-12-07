import { getPlan } from "../lib/plan.ts";
import { YouTubeButton } from "../components/YouTubeButton.tsx";

export function WarmUpView({ wkey, onPhoto }: { wkey: string; onPhoto: (base: string, title: string, j: number) => void }) {
  const w = getPlan().warmups[wkey];
  return (
    <>
      <div className="dayhead">
        <div>
          <h1>{w.t}</h1>
          <p>
            Before {w.days}. About {w.min}, done in this order.
          </p>
        </div>
      </div>
      <div className="summary">
        <span>{w.steps.length + 1} steps</span>
        <span>{w.min}</span>
        <span>No heavy stretching holds</span>
      </div>
      {w.steps.map((s, i) => (
        <article className="ex wu" data-title={s.n} key={s.i + i}>
          <div className="ph">
            {[0, 1].map(j => (
              <div key={j}>
                <img
                  src={`images/wu/${s.i}_${j}.jpg`}
                  alt={`${s.n}, ${j ? "finish" : "start"}`}
                  loading="lazy"
                  onClick={() => onPhoto("images/full/wu/" + s.i, s.n, j)}
                />
                <span>{j ? "Finish" : "Start"}</span>
              </div>
            ))}
          </div>
          <div className="exb">
            <div className="exh">
              <span className="num">{i + 1}</span>
              <div className="exn">
                <h2>{s.n}</h2>
                <div className="dose">{s.dose}</div>
              </div>
              <YouTubeButton video={s.yt} query={s.n + " warm up how to"} />
            </div>
            <p className="how">{s.how}</p>
            <p className="tip">{s.why}</p>
          </div>
        </article>
      ))}
      <div className="wustep plain">
        <span className="num">{w.steps.length + 1}</span>
        <div>
          <h2 className="cond">Ramp-up sets</h2>
          <p>
            Go to your first exercise ({w.first}) and do the warm-up sets listed on its card, then start your working
            sets.
          </p>
          <p className="why">Light sets with few reps prepare you for the heavy weight without tiring you.</p>
        </div>
      </div>
      <p className="note" style={{ marginTop: 14 }}>
        Keep these moving and light; save long stretching holds for after your session, since holding stretches for a
        long time right before lifting can slightly reduce strength.
      </p>
    </>
  );
}
