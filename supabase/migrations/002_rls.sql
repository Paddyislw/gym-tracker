-- Gym Tracker: row-level security and sign-in helpers.
-- Nobody reads another user's rows. Other people's numbers only reach the app
-- through the leaderboard functions in 003.

alter table public.plans        enable row level security;
alter table public.profiles     enable row level security;
alter table public.workout_logs enable row level security;
alter table public.body_weights enable row level security;

-- explicit grants (RLS below still limits rows)
grant select on public.plans to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update on public.workout_logs to authenticated;
grant select, insert, update on public.body_weights to authenticated;
grant select, insert, update, delete on public.plans, public.profiles, public.workout_logs, public.body_weights to service_role;

-- plans: anyone may read active plans; nobody writes from the app
create policy "read active plans" on public.plans
  for select to anon, authenticated using (is_active);

-- profiles: your own row only; only these columns can be changed by you
create policy "read own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "update own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, plan_id, share_bodyweight) on public.profiles to authenticated;

-- workout_logs: own rows only; deletes are soft (deleted = true)
create policy "read own logs" on public.workout_logs
  for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own logs" on public.workout_logs
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update own logs" on public.workout_logs
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke delete on public.workout_logs from anon, authenticated;
revoke all on public.workout_logs from anon;

-- body_weights: own rows only; soft delete
create policy "read own body weight" on public.body_weights
  for select to authenticated using (user_id = (select auth.uid()));
create policy "insert own body weight" on public.body_weights
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update own body weight" on public.body_weights
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke delete on public.body_weights from anon, authenticated;
revoke all on public.body_weights from anon;

-- private schema: no API access at all
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

-- ---------- sign-in helpers, callable only by the pin-auth Edge Function ----------

-- Set or replace a user's PIN.
create or replace function public.pin_set(p_user uuid, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_pin !~ '^[0-9]{4}$' then raise exception 'PIN must be 4 digits'; end if;
  insert into private.pin_auth (user_id, pin_hash)
  values (p_user, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update
    set pin_hash = excluded.pin_hash, failed_count = 0, locked_until = null;
end $$;

-- Check a username + PIN. 5 wrong PINs lock the account for 15 minutes.
-- status: ok | wrong | locked | unknown
create or replace function public.pin_verify(p_username text, p_pin text)
returns table (user_id uuid, status text, locked_until timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_row private.pin_auth%rowtype;
begin
  select p.id into v_user from public.profiles p where lower(p.username) = lower(p_username);
  if v_user is null then
    return query select null::uuid, 'unknown'::text, null::timestamptz; return;
  end if;
  select * into v_row from private.pin_auth a where a.user_id = v_user for update;
  if not found then
    return query select v_user, 'unknown'::text, null::timestamptz; return;
  end if;
  if v_row.locked_until is not null and v_row.locked_until > now() then
    return query select v_user, 'locked'::text, v_row.locked_until; return;
  end if;
  if v_row.pin_hash = extensions.crypt(coalesce(p_pin, ''), v_row.pin_hash) then
    update private.pin_auth a set failed_count = 0, locked_until = null where a.user_id = v_user;
    return query select v_user, 'ok'::text, null::timestamptz; return;
  end if;
  update private.pin_auth a
     set failed_count = case when a.failed_count + 1 >= 5 then 0 else a.failed_count + 1 end,
         locked_until = case when a.failed_count + 1 >= 5 then now() + interval '15 minutes' else null end
   where a.user_id = v_user
  returning a.locked_until into v_row.locked_until;
  if v_row.locked_until is not null then
    return query select v_user, 'locked'::text, v_row.locked_until; return;
  end if;
  return query select v_user, 'wrong'::text, null::timestamptz;
end $$;

revoke execute on function public.pin_set(uuid, text) from public, anon, authenticated;
revoke execute on function public.pin_verify(text, text) from public, anon, authenticated;
grant execute on function public.pin_set(uuid, text) to service_role;
grant execute on function public.pin_verify(text, text) to service_role;

-- Is a username free? Callable by anyone, so sign-up can say so before submit.
create or replace function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_username ~ '^[A-Za-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles p where lower(p.username) = lower(p_username));
$$;
grant execute on function public.username_available(text) to anon, authenticated;

-- Admin: reset a friend's PIN from the SQL editor, e.g.
--   select public.admin_reset_pin('paddy', '1234');
create or replace function public.admin_reset_pin(p_username text, p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select id into v_user from public.profiles where lower(username) = lower(p_username);
  if v_user is null then return 'no such user'; end if;
  perform public.pin_set(v_user, p_pin);
  return 'PIN reset';
end $$;
revoke execute on function public.admin_reset_pin(text, text) from public, anon, authenticated;
