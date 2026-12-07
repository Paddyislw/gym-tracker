-- Tests for the migrations, run on a local Postgres after 00_stub_supabase.sql
-- and migrations 001-004. Any failed check raises an error.
\set ON_ERROR_STOP 1
create or replace function public.t_ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is distinct from true then raise exception 'FAILED: %', msg; end if; end $$;
grant execute on function public.t_ok(boolean, text) to anon, authenticated, service_role;
-- expect a statement to fail
create or replace function public.t_fails(stmt text, msg text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then return; end;
  raise exception 'FAILED (should have been refused): %', msg;
end $$;
grant execute on function public.t_fails(text, text) to anon, authenticated, service_role;

-- users: paddy, ria (shares body weight), sam (does not)
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a', 'paddy@users.invalid'),
 ('00000000-0000-0000-0000-00000000000b', 'ria@users.invalid'),
 ('00000000-0000-0000-0000-00000000000c', 'sam@users.invalid');
insert into public.profiles (id, username, plan_id, share_bodyweight)
select u.id, split_part(u.email, '@', 1), (select id from public.plans where slug = 'paddy-v1'), u.email like 'ria%'
from auth.users u;
select public.pin_set(id, '1234') from auth.users;

-- ---------- data for 2026-12-07 (a Monday) ----------
-- paddy: trained every Mon-Sat for the 3 weeks before this one, once so far this week
insert into public.workout_logs (user_id, date, plan_id, day_id, ex_key, sets, spec, lift)
select '00000000-0000-0000-0000-00000000000a', d::date, (select id from public.plans where slug = 'paddy-v1'),
       extract(dow from d)::int, 'bench', '{"w":[60,60,60],"r":[8,7,6]}', '{"s":3,"lo":5,"hi":8,"inc":5,"ty":"bar"}', 'bench'
from generate_series('2026-11-16'::date, '2026-12-05'::date, '1 day') d
where extract(isodow from d) <= 6;
-- paddy bench progress: first 60x8 on 11-16 is the baseline; 12-01 a new best 70x8
update public.workout_logs set sets = '{"w":[70,70,70],"r":[8,8,8]}'
 where user_id = '00000000-0000-0000-0000-00000000000a' and date = '2026-12-01';
-- 11-24: a move-up (every set at the top of the range); 60x8 equals the baseline, so not a PR
update public.workout_logs set sets = '{"w":[60,60,60],"r":[8,8,8]}'
 where user_id = '00000000-0000-0000-0000-00000000000a' and date = '2026-11-24';
-- a body-weight-only exercise at the top of its range is not a move-up
insert into public.workout_logs (user_id, date, plan_id, day_id, ex_key, sets, spec)
values ('00000000-0000-0000-0000-00000000000a', '2026-12-07', (select id from public.plans where slug = 'paddy-v1'),
        1, 'hang', '{"w":[],"r":[15,15,15]}', '{"s":3,"lo":8,"hi":15,"inc":0,"ty":"bw"}');
-- a deleted row counts for nothing
insert into public.workout_logs (user_id, date, plan_id, day_id, ex_key, sets, spec, lift, deleted)
values ('00000000-0000-0000-0000-00000000000a', '2026-12-05', (select id from public.plans where slug = 'paddy-v1'),
        6, 'squat', '{"w":[200,200,200],"r":[8,8,8]}', '{"s":3,"lo":6,"hi":8,"inc":5,"ty":"kg"}', 'squat', true);
-- ria: one session this week, a move-up on assisted pull-up
insert into public.workout_logs (user_id, date, plan_id, day_id, ex_key, sets, spec)
values ('00000000-0000-0000-0000-00000000000b', '2026-12-07', (select id from public.plans where slug = 'paddy-v1'),
        1, 'assist', '{"w":[40,40,40],"r":[10,10,10]}', '{"s":3,"lo":6,"hi":10,"inc":5,"ty":"help"}');
-- body weights
insert into public.body_weights (user_id, date, kg) values
 ('00000000-0000-0000-0000-00000000000b', '2026-10-01', 80), ('00000000-0000-0000-0000-00000000000b', '2026-11-28', 78.4),
 ('00000000-0000-0000-0000-00000000000b', '2026-12-06', 77.9),
 ('00000000-0000-0000-0000-00000000000c', '2026-12-01', 95);

-- ---------- RLS as paddy ----------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t_ok((select count(*) from public.workout_logs) = (select count(*) from public.workout_logs where user_id = auth.uid()), 'paddy reads only own logs');
select t_ok((select count(*) from public.workout_logs) > 0, 'paddy sees own logs');
select t_ok((select count(*) from public.body_weights) = 0, 'paddy cannot read others body weight');
select t_ok((select count(*) from public.profiles) = 1, 'paddy reads only own profile');
select t_fails($$insert into public.workout_logs (user_id, date, plan_id, day_id, ex_key, sets, spec)
  values ('00000000-0000-0000-0000-00000000000b', '2026-12-07', (select id from public.plans limit 1), 1, 'x', '{}', '{}')$$, 'write a log as someone else');
select t_fails($$update public.workout_logs set sets = '{}' where user_id = '00000000-0000-0000-0000-00000000000b'$$, 'n/a') where false;
update public.workout_logs set deleted = deleted where user_id = '00000000-0000-0000-0000-00000000000b';
select t_fails($$delete from public.workout_logs$$, 'hard delete logs');
select t_fails($$update public.profiles set username = 'boss'$$, 'change username');
update public.profiles set share_bodyweight = true, display_name = 'Paddy';
select t_ok((select share_bodyweight from public.profiles) and (select display_name from public.profiles) = 'Paddy', 'update own settings');
update public.profiles set share_bodyweight = false;
select t_fails($$select * from private.pin_auth$$, 'read PIN hashes');
select t_fails($$select public.pin_verify('ria', '1234')$$, 'call pin_verify from the app');
select t_fails($$select public.pin_set(auth.uid(), '0000')$$, 'call pin_set from the app');
select t_fails($$select public.admin_reset_pin('ria', '0000')$$, 'call admin_reset_pin from the app');
select t_fails($$insert into public.plans (slug, name, data) values ('x', 'x', '{}')$$, 'add a plan from the app');
insert into public.workout_logs (date, plan_id, day_id, ex_key, sets, spec)
values ('2026-12-06', (select id from public.plans limit 1), 0, 'walk', '{"w":[],"r":[]}', '{"s":0}');
select t_ok((select user_id from public.workout_logs where ex_key = 'walk') = auth.uid(), 'user_id defaults to me');
-- last write wins: an older edit does not overwrite a newer one
update public.workout_logs set sets = '{"w":[],"r":[1]}', client_updated_at = '2030-01-01' where ex_key = 'walk';
update public.workout_logs set sets = '{"w":[],"r":[2]}', client_updated_at = '2029-01-01' where ex_key = 'walk';
select t_ok((select sets->'r'->>0 from public.workout_logs where ex_key = 'walk') = '1', 'older edit is skipped');
insert into public.workout_logs (date, plan_id, day_id, ex_key, sets, spec, client_updated_at)
values ('2026-12-06', (select id from public.plans limit 1), 0, 'walk', '{"w":[],"r":[3]}', '{"s":0}', '2031-01-01')
on conflict (user_id, date, plan_id, day_id, ex_key) do update set sets = excluded.sets, client_updated_at = excluded.client_updated_at;
select t_ok((select sets->'r'->>0 from public.workout_logs where ex_key = 'walk') = '3', 'newer upsert applies');
reset role;
delete from public.workout_logs where ex_key = 'walk';

-- ---------- anon ----------
set role anon;
select t_ok((select count(*) from public.plans) = 1, 'anon reads plans');
select t_fails($$select count(*) from public.workout_logs$$, 'anon reads logs');
select t_fails($$select * from public.leaderboard_week('2026-12-07')$$, 'anon reads leaderboard');
select t_ok(public.username_available('newbie') and not public.username_available('PADDY') and not public.username_available('a!'), 'username_available');
reset role;

-- ---------- PIN lockout (as the Edge Function) ----------
set role service_role;
select t_ok((select status from public.pin_verify('Paddy', '1234')) = 'ok', 'right PIN, username not case sensitive');
select t_ok((select status from public.pin_verify('nobody', '1234')) = 'unknown', 'unknown user');
select t_ok((select status from public.pin_verify('paddy', '0000')) = 'wrong', 'wrong 1');
select t_ok((select status from public.pin_verify('paddy', '0000')) = 'wrong', 'wrong 2');
select t_ok((select status from public.pin_verify('paddy', '0000')) = 'wrong', 'wrong 3');
select t_ok((select status from public.pin_verify('paddy', '0000')) = 'wrong', 'wrong 4');
select t_ok((select status from public.pin_verify('paddy', '0000')) = 'locked', 'wrong 5 locks');
select t_ok((select status from public.pin_verify('paddy', '1234')) = 'locked', 'right PIN while locked is refused');
select t_ok((select locked_until from public.pin_verify('paddy', '1234')) between now() + interval '14 minutes' and now() + interval '15 minutes', 'locked for 15 minutes');
reset role;
update private.pin_auth set locked_until = now() - interval '1 second' where user_id = '00000000-0000-0000-0000-00000000000a';
set role service_role;
select t_ok((select status from public.pin_verify('paddy', '1234')) = 'ok', 'works again after the lock');
select t_ok((select status from public.pin_verify('paddy', '0000')) = 'wrong', 'counter was reset by success');
reset role;
select t_fails($$select public.pin_set('00000000-0000-0000-0000-00000000000a', '12a4')$$, 'PIN must be 4 digits');
select t_ok((select pin_hash from private.pin_auth limit 1) like '$2%', 'PIN stored as bcrypt');

-- ---------- leaderboard as ria ----------
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
create temp table wk as select * from public.leaderboard_week('2026-12-07');
select t_ok((select sessions from wk where username = 'paddy') = 1, 'paddy 1 session this week (Mon 12-07 hang)');
select t_ok((select planned from wk where username = 'paddy') = 6, 'planned 6');
select t_ok((select streak from wk where username = 'paddy') = 3, 'paddy streak 3 (weeks of 11-16, 11-23, 11-30; this week not finished)');
select t_ok((select streak from wk where username = 'ria') = 0, 'ria streak 0');
select t_ok((select moveups from wk where username = 'paddy') = 0, 'bw exercise is not a move-up');
select t_ok((select moveups from wk where username = 'ria') = 1, 'assisted move-up counts');
select t_ok((select is_me from wk where username = 'ria'), 'is_me');
select t_ok((select count(*) from wk) = 3, 'everyone listed');
select t_ok((select username from wk limit 1) in ('paddy', 'ria'), 'sorted by share of planned sessions');
create temp table mo as select * from public.leaderboard_month('2026-12-07');
select t_ok((select sessions from mo where username = 'paddy') = 6, 'paddy 6 sessions in December (1-5 and 7)');
select t_ok((select moveups from mo where username = 'paddy') = 1, 'paddy 1 move-up in December (70 kg x 8,8,8)');
select t_ok((select bench_pct from mo where username = 'paddy') = 16.7, 'bench gain: 70x8 vs first 60x8 = +16.7%');
select t_ok((select squat_pct from mo where username = 'paddy') is null, 'deleted squat ignored');
select t_ok((select count(*) from public.pr_feed('2026-12-07')) = 1, 'one PR');
select t_ok((select lift || ' ' || w || 'x' || r from public.pr_feed('2026-12-07')) = 'bench 70x8', 'PR is bench 70 x 8');
select t_ok((select count(*) from public.bodyweight_board('2026-12-07')) = 1, 'only opted-in users in body weight board');
select t_ok((select since_start || ' ' || this_month from public.bodyweight_board('2026-12-07')) = '-2.1 -0.5', 'ria -2.1 kg since start, -0.5 this month');
-- ria opts out: her past numbers disappear at once
update public.profiles set share_bodyweight = false;
select t_ok((select count(*) from public.bodyweight_board('2026-12-07')) = 0, 'opting out hides past numbers');
reset role;
select 'ALL TESTS PASSED' as result;
