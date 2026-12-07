import { findDay, getPlan } from "../lib/plan.ts";
import { today } from "../lib/dates.ts";
import { ExerciseCard } from "./ExerciseCard.tsx";

export function DayView({
  dayId,
  date,
  setDate,
  goWarmup,
  onPhoto,
}: {
  dayId: number;
  date: string;
  setDate: (d: string) => void;
  goWarmup: (key: string) => void;
  onPhoto: (base: string, title: string, j: number) => void;
}) {
  const day = findDay(dayId);
  const isToday = date == today;
  const head = (
    <div className="dayhead">
      <div>
        <h1>
          {day.d}: {day.t}
        </h1>
        <p>{day.sub}</p>
      </div>
      {day.items.length ? (
        <label className="datebox">
          Logging for{isToday ? " today" : ""}
          <input
            type="date"
            id="date"
            value={date}
            max={today}
            onChange={e => {
              if (e.target.value) setDate(e.target.value > today ? today : e.target.value);
            }}
          />
        </label>
      ) : null}
    </div>
  );
  if (!day.items.length) {
    const next = findDay(getPlan().order[0]);
    return (
      <>
        {head}
        <div className="rest">
          <h2 className="cond" style={{ fontSize: 28, margin: "0 0 8px" }}>
            {getPlan().text.restTitle}
          </h2>
          <p>{getPlan().text.rest}</p>
          <p className="note">
            Next session: {next.d}, {next.t}.
          </p>
        </div>
      </>
    );
  }
  const sets = day.items.reduce((a, b) => a + b.s, 0);
  const wu = day.warmup ? getPlan().warmups[day.warmup] : null;
  return (
    <>
      {head}
      <div className="summary">
        {wu ? (
          <button type="button" className="wulink" onClick={() => goWarmup(day.warmup!)}>
            Start with the {wu.t.toLowerCase()} ({wu.min}) &rarr;
          </button>
        ) : null}
        <span>{day.items.length} exercises</span>
        <span>{sets} working sets</span>
        <span>{getPlan().text.cardio}</span>
      </div>
      {day.items.map((it, i) => (
        <ExerciseCard key={`${date}|${day.id}|${i}`} day={day} it={it} n={i + 1} date={date} onPhoto={onPhoto} />
      ))}
      <div className="end">
        <b>Finish:</b> {getPlan().text.finish} Everything you typed is already saved.
      </div>
    </>
  );
}
