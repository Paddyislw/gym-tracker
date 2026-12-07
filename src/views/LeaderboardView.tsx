import { useEffect, useState } from "react";
import { sb } from "../lib/supabase.ts";
import { useAccountState } from "../lib/account.ts";
import { syncNow } from "../lib/sync.ts";
import { fmt, nice, today } from "../lib/dates.ts";

interface WeekRow {
  username: string;
  display_name: string | null;
  is_me: boolean;
  sessions: number;
  planned: number;
  streak: number;
  moveups: number;
}
interface MonthRow {
  username: string;
  display_name: string | null;
  is_me: boolean;
  sessions: number;
  moveups: number;
  bench_pct: number | null;
  squat_pct: number | null;
  deadlift_pct: number | null;
  row_pct: number | null;
}
interface PrRow {
  username: string;
  display_name: string | null;
  is_me: boolean;
  lift: string;
  date: string;
  w: number;
  r: number;
}
interface BwRow {
  username: string;
  display_name: string | null;
  is_me: boolean;
  since_start: number | null;
  this_month: number | null;
}
interface Board {
  week: WeekRow[];
  month: MonthRow[];
  prs: PrRow[];
  bw: BwRow[];
  at: number;
}

const CACHE = "gymtracker.board";
const LIFT: Record<string, string> = { bench: "bench", squat: "squat", deadlift: "deadlift", row: "row" };
const name = (r: { username: string; display_name: string | null }) => r.display_name || r.username;
const pct = (v: number | null) => (v == null ? "" : `${v > 0 ? "+" : ""}${fmt(v)}%`);
const kg = (v: number | null) => (v == null ? "" : `${v > 0 ? "+" : ""}${fmt(v)} kg`);

async function fetchBoard(): Promise<Board> {
  const c = sb()!;
  await syncNow(); // include anything logged on this phone
  const [w, m, p, b] = await Promise.all([
    c.rpc("leaderboard_week", { p_today: today }),
    c.rpc("leaderboard_month", { p_today: today }),
    c.rpc("pr_feed", { p_today: today, p_limit: 20 }),
    c.rpc("bodyweight_board", { p_today: today }),
  ]);
  const err = w.error || m.error || p.error || b.error;
  if (err) throw new Error(err.message);
  return { week: w.data, month: m.data, prs: p.data, bw: b.data, at: Date.now() };
}

export function LeaderboardView({ goSettings }: { goSettings: () => void }) {
  const { uid } = useAccountState();
  const [tab, setTab] = useState<"week" | "month">("week");
  const [board, setBoard] = useState<Board | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(CACHE) || "null");
    } catch {
      return null;
    }
  });
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!uid) return;
    let live = true;
    fetchBoard()
      .then(b => {
        if (!live) return;
        setBoard(b);
        setErr("");
        localStorage.setItem(CACHE, JSON.stringify(b));
      })
      .catch(e => live && setErr(navigator.onLine ? `Couldn't load the leaderboard (${e.message}).` : "You're offline."));
    return () => {
      live = false;
    };
  }, [uid]);

  const head = (
    <div className="dayhead">
      <div>
        <h1>Leaderboard</h1>
        <p>Everyone against their own starting point: showing up, moving up and getting stronger.</p>
      </div>
    </div>
  );
  if (!uid)
    return (
      <>
        {head}
        <div className="panel">
          <p className="note">Sign in to see how your friends are doing and to join in.</p>
          <div className="row">
            <button className="btn" type="button" onClick={goSettings}>
              Sign in
            </button>
          </div>
        </div>
      </>
    );

  return (
    <>
      {head}
      <div className="lbnav board-tabs" role="tablist">
        {(["week", "month"] as const).map(t => (
          <button key={t} type="button" role="tab" aria-pressed={tab === t} aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === "week" ? "This week" : "This month"}
          </button>
        ))}
      </div>
      {err ? <p className="note">{err}{board ? ` Showing what was loaded ${new Date(board.at).toLocaleString()}.` : ""}</p> : null}
      {!board ? <p className="note">Loading...</p> : null}
      {board && tab === "week" ? (
        <div className="panel">
          <h2>Consistency</h2>
          <table className="board">
            <thead>
              <tr>
                <th></th>
                <th>Sessions</th>
                <th>Streak</th>
                <th>Move-ups</th>
              </tr>
            </thead>
            <tbody>
              {board.week.map(r => (
                <tr key={r.username} className={r.is_me ? "me" : ""}>
                  <td>{name(r)}</td>
                  <td>
                    {r.sessions}/{r.planned}
                  </td>
                  <td>{r.streak ? `${r.streak} wk` : "0"}</td>
                  <td>{r.moveups}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            Streak: weeks in a row with at least {board.week[0] ? Math.max(board.week[0].planned - 1, 1) : 5} sessions. Move-ups: exercises
            where every set hit the top of the range, so the weight goes up next time.
          </p>
        </div>
      ) : null}
      {board && tab === "month" ? (
        <>
          <div className="panel">
            <h2>Strength and move-ups</h2>
            <table className="board">
              <thead>
                <tr>
                  <th></th>
                  <th>Sessions</th>
                  <th>Move-ups</th>
                  <th>Bench</th>
                  <th>Squat</th>
                  <th>Deadlift</th>
                  <th>Row</th>
                </tr>
              </thead>
              <tbody>
                {board.month.map(r => (
                  <tr key={r.username} className={r.is_me ? "me" : ""}>
                    <td>{name(r)}</td>
                    <td>{r.sessions}</td>
                    <td>{r.moveups}</td>
                    <td>{pct(r.bench_pct)}</td>
                    <td>{pct(r.squat_pct)}</td>
                    <td>{pct(r.deadlift_pct)}</td>
                    <td>{pct(r.row_pct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">
              Strength gain: best estimated one-rep max in the last 30 days compared with your first session of that lift.
            </p>
          </div>
          {board.bw.length ? (
            <div className="panel">
              <h2>Body weight change</h2>
              {board.bw.map(r => (
                <div className="hrow" key={r.username}>
                  <span>{name(r)}</span>
                  <span>
                    {kg(r.since_start)} since start{r.this_month != null ? `, ${kg(r.this_month)} this month` : ""}
                  </span>
                </div>
              ))}
              <p className="note">Only people who turned on sharing in Settings.</p>
            </div>
          ) : null}
        </>
      ) : null}
      {board ? (
        <div className="panel">
          <h2>New bests</h2>
          {board.prs.length ? (
            board.prs.map((r, i) => (
              <div className="hrow" key={i}>
                <span>{nice(r.date)}</span>
                <span>
                  {name(r)} hit a new best on {LIFT[r.lift] ?? r.lift}: {fmt(r.w)} kg x {r.r}
                </span>
              </div>
            ))
          ) : (
            <p className="note">No new bests yet. They show up here when someone beats their best bench, squat, deadlift or row.</p>
          )}
        </div>
      ) : null}
    </>
  );
}
