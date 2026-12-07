-- Gym Tracker: leaderboard. Each function returns figures, never raw rows, and
-- is callable by signed-in users only. Everyone is compared with themselves:
-- no raw kg or total volume ranking.

-- ---------- helpers (private, used by the functions below) ----------

-- At least one set with reps > 0 (the app's "logged" rule).
create or replace function private.gt_logged(p_sets jsonb) returns boolean
language sql immutable as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(p_sets -> 'r', '[]')) x
    where jsonb_typeof(x) = 'number' and x::numeric > 0);
$$;

-- Move-up: a weighted exercise where every planned set reached the top of the
-- range and a weight was logged, exactly when the app says "Passed!".
create or replace function private.gt_moveup(p_sets jsonb, p_spec jsonb) returns boolean
language sql immutable as $$
  select coalesce(p_spec ->> 'ty', '') not in ('bw', 'time')
     and (select count(*) from jsonb_array_elements(coalesce(p_sets -> 'r', '[]')) with ordinality r(v, i)
           where r.i <= (p_spec ->> 's')::int and jsonb_typeof(r.v) = 'number'
             and r.v::numeric >= (p_spec ->> 'hi')::numeric) >= (p_spec ->> 's')::int
     and exists (select 1 from jsonb_array_elements(coalesce(p_sets -> 'w', '[]')) with ordinality w(v, i)
           where w.i <= (p_spec ->> 's')::int and jsonb_typeof(w.v) = 'number' and w.v::numeric > 0);
$$;

-- Best set of a log by estimated 1-rep max (Epley: w x (1 + r / 30)).
create or replace function private.gt_best_set(p_sets jsonb, p_spec jsonb)
returns table (e1rm numeric, w numeric, r int)
language sql immutable as $$
  select round(w.v::numeric * (1 + r.v::numeric / 30), 2), w.v::numeric, r.v::int
    from jsonb_array_elements(coalesce(p_sets -> 'w', '[]')) with ordinality w(v, i)
    join jsonb_array_elements(coalesce(p_sets -> 'r', '[]')) with ordinality r(v, i) on r.i = w.i
   where w.i <= coalesce((p_spec ->> 's')::int, 99)
     and jsonb_typeof(w.v) = 'number' and jsonb_typeof(r.v) = 'number'
     and w.v::numeric > 0 and r.v::numeric > 0
   order by 1 desc, 2 desc
   limit 1;
$$;

-- Training days in the user's plan (6 for Paddy Workout V1).
create or replace function private.gt_planned(p_plan uuid) returns int
language sql stable as $$
  select coalesce((select count(*)::int from public.plans pl, jsonb_array_elements(pl.data -> 'days') d
                    where pl.id = p_plan and jsonb_array_length(d -> 'items') > 0), 6);
$$;

-- ---------- Week tab ----------
-- p_today = the phone's local date, so weeks run Monday to Sunday locally.
create or replace function public.leaderboard_week(p_today date)
returns table (user_id uuid, username text, display_name text, is_me boolean,
               sessions int, planned int, streak int, moveups int)
language sql stable security definer set search_path = '' as $$
  with wk as (select (p_today - ((extract(isodow from p_today)::int) - 1)) as ws),
  u as (
    select p.id, p.username as username, p.display_name, private.gt_planned(p.plan_id) as planned
      from public.profiles p),
  sess as (
    select distinct l.user_id, l.date
      from public.workout_logs l
     where not l.deleted and private.gt_logged(l.sets) and l.date <= p_today),
  weeks as (
    select s.user_id, s.date - ((extract(isodow from s.date)::int) - 1) as ws, count(*)::int as n
      from sess s group by 1, 2),
  scored as (
    select u.*,
      coalesce((select w.n from weeks w, wk where w.user_id = u.id and w.ws = wk.ws), 0) as sessions,
      (select count(*)::int from public.workout_logs l, wk
        where l.user_id = u.id and not l.deleted and l.date between wk.ws and least(wk.ws + 6, p_today)
          and private.gt_moveup(l.sets, l.spec)) as moveups,
      -- streak: consecutive weeks with at least (planned - 1) sessions; an
      -- unfinished current week does not break it
      (select st.k - st.start from (
         select s0.start,
                coalesce((select min(g.k) from generate_series(s0.start, 260) g(k), wk
                           where not exists (select 1 from weeks w where w.user_id = u.id
                                               and w.ws = wk.ws - 7 * g.k and w.n >= greatest(u.planned - 1, 1))), 261) as k
           from (select case when exists (select 1 from weeks w, wk where w.user_id = u.id and w.ws = wk.ws
                                            and w.n >= greatest(u.planned - 1, 1)) then 0 else 1 end as start) s0
       ) st) as streak
    from u)
  select id, username, display_name, id = auth.uid(), sessions, planned, streak, moveups
    from scored
   order by sessions::numeric / greatest(planned, 1) desc, streak desc, lower(username);
$$;

-- ---------- Month tab ----------
-- Strength gain %: best estimated 1RM in the last 30 days vs the first session
-- ever logged for that lift. Null until there is a later session to compare.
create or replace function public.leaderboard_month(p_today date)
returns table (user_id uuid, username text, display_name text, is_me boolean,
               sessions int, moveups int,
               bench_pct numeric, squat_pct numeric, deadlift_pct numeric, row_pct numeric)
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', p_today)::date as ms),
  best as (
    select l.user_id, l.lift, l.date, b.e1rm
      from public.workout_logs l
      cross join lateral private.gt_best_set(l.sets, l.spec) b
     where l.lift is not null and not l.deleted and l.date <= p_today),
  firsts as (
    select distinct on (user_id, lift) user_id, lift, date, e1rm
      from best order by user_id, lift, date, e1rm desc),
  recent as (
    select b.user_id, b.lift, max(b.e1rm) as e1rm
      from best b join firsts f using (user_id, lift)
     where b.date >= p_today - 29 and b.date > f.date
     group by 1, 2),
  gains as (
    select f.user_id, f.lift, round((r.e1rm - f.e1rm) / f.e1rm * 100, 1) as pct
      from firsts f join recent r using (user_id, lift)),
  scored as (
    select p.id, p.username as username, p.display_name,
      (select count(distinct l.date)::int from public.workout_logs l, m
        where l.user_id = p.id and not l.deleted and l.date between m.ms and p_today
          and private.gt_logged(l.sets)) as sessions,
      (select count(*)::int from public.workout_logs l, m
        where l.user_id = p.id and not l.deleted and l.date between m.ms and p_today
          and private.gt_moveup(l.sets, l.spec)) as moveups,
      (select g.pct from gains g where g.user_id = p.id and g.lift = 'bench') as bench_pct,
      (select g.pct from gains g where g.user_id = p.id and g.lift = 'squat') as squat_pct,
      (select g.pct from gains g where g.user_id = p.id and g.lift = 'deadlift') as deadlift_pct,
      (select g.pct from gains g where g.user_id = p.id and g.lift = 'row') as row_pct
    from public.profiles p)
  select id, username, display_name, id = auth.uid(), sessions, moveups,
         bench_pct, squat_pct, deadlift_pct, row_pct
    from scored
   order by moveups desc,
            coalesce((coalesce(bench_pct, 0) + coalesce(squat_pct, 0) + coalesce(deadlift_pct, 0) + coalesce(row_pct, 0)), 0) desc,
            lower(username);
$$;

-- ---------- PR feed ----------
-- A set whose estimated 1RM beats every earlier session of that lift for that
-- person. The first session of a lift is the baseline, not a PR.
create or replace function public.pr_feed(p_today date, p_limit int default 20)
returns table (username text, display_name text, is_me boolean, lift text, date date, w numeric, r int)
language sql stable security definer set search_path = '' as $$
  with best as (
    select l.user_id, l.lift, l.date, b.e1rm, b.w, b.r
      from public.workout_logs l
      cross join lateral private.gt_best_set(l.sets, l.spec) b
     where l.lift is not null and not l.deleted and l.date <= p_today),
  ranked as (
    select b.*, max(b.e1rm) over (partition by b.user_id, b.lift order by b.date
                                  rows between unbounded preceding and 1 preceding) as prev_best
      from best b)
  select p.username, p.display_name, p.id = auth.uid(), x.lift, x.date, x.w, x.r
    from ranked x join public.profiles p on p.id = x.user_id
   where x.prev_best is not null and x.e1rm > x.prev_best
   order by x.date desc, p.username
   limit least(greatest(p_limit, 1), 50);
$$;

-- ---------- Body weight (opt-in) ----------
-- Only users whose share_bodyweight is on right now. Turning it off hides
-- their past numbers at once. Change in kg only; listed, not ranked.
create or replace function public.bodyweight_board(p_today date)
returns table (username text, display_name text, is_me boolean, since_start numeric, this_month numeric)
language sql stable security definer set search_path = '' as $$
  with m as (select date_trunc('month', p_today)::date as ms),
  bw as (
    select b.user_id, b.date, b.kg from public.body_weights b
      join public.profiles p on p.id = b.user_id and p.share_bodyweight
     where not b.deleted and b.date <= p_today),
  agg as (
    select bw.user_id,
      (select kg from bw x where x.user_id = bw.user_id order by date limit 1) as first_kg,
      (select kg from bw x where x.user_id = bw.user_id order by date desc limit 1) as last_kg,
      coalesce((select kg from bw x, m where x.user_id = bw.user_id and x.date < m.ms order by date desc limit 1),
               (select kg from bw x, m where x.user_id = bw.user_id and x.date >= m.ms order by date limit 1)) as month_base,
      exists (select 1 from bw x, m where x.user_id = bw.user_id and x.date >= m.ms) as has_month
    from bw group by bw.user_id)
  select p.username, p.display_name, p.id = auth.uid(),
         round(a.last_kg - a.first_kg, 1),
         case when a.has_month then round(a.last_kg - a.month_base, 1) end
    from agg a join public.profiles p on p.id = a.user_id
   order by lower(p.username);
$$;

revoke execute on function public.leaderboard_week(date), public.leaderboard_month(date),
  public.pr_feed(date, int), public.bodyweight_board(date) from public, anon;
grant execute on function public.leaderboard_week(date), public.leaderboard_month(date),
  public.pr_feed(date, int), public.bodyweight_board(date) to authenticated;
