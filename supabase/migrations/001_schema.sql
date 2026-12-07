-- Gym Tracker: tables.
-- Run in the Supabase SQL editor, in file order (001, 002, 003, 004).

create extension if not exists pgcrypto with schema extensions;

-- Workout plans. Add a plan by inserting a row; never edit a plan in place:
-- a change is a new row with a higher version.
create table public.plans (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  version    int  not null default 1,
  data       jsonb not null,          -- {days, exercises, warmups, order, units, text}
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- One row per user, created by the pin-auth function at sign-up.
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  username         text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  display_name     text check (char_length(display_name) <= 40),
  plan_id          uuid references public.plans (id),
  share_bodyweight boolean not null default false,
  created_at       timestamptz not null default now()
);

-- usernames are unique ignoring case
create unique index profiles_username_lower on public.profiles (lower(username));

-- One row = one exercise on one date, the same grain as the app's
-- log[date]["dayId:exKey"]. sets has the app's own shape: {"w":[...],"r":[...]}.
-- spec is a snapshot of the plan item when logged: {"s","lo","hi","inc","ty"}.
create table public.workout_logs (
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date              date not null,
  plan_id           uuid not null references public.plans (id),
  day_id            int  not null,
  ex_key            text not null,
  sets              jsonb not null,
  spec              jsonb not null,
  lift              text check (lift in ('bench', 'squat', 'deadlift', 'row')),
  deleted           boolean not null default false,
  client_updated_at timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (user_id, date, plan_id, day_id, ex_key)
);
create index workout_logs_sync on public.workout_logs (user_id, updated_at);
create index workout_logs_lift on public.workout_logs (lift, user_id, date) where lift is not null;
create index workout_logs_date on public.workout_logs (date);

-- Body weight: owner-only, always.
create table public.body_weights (
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date              date not null,
  kg                numeric(5, 2) check (deleted or (kg > 0 and kg < 500)),
  deleted           boolean not null default false,
  client_updated_at timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (user_id, date)
);
create index body_weights_sync on public.body_weights (user_id, updated_at);

-- PIN hashes and lockout. Not exposed through the API; only the pin-auth
-- Edge Function reaches it, through service-role-only functions in 002.
create schema if not exists private;
create table private.pin_auth (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  pin_hash     text not null,
  failed_count int not null default 0,
  locked_until timestamptz
);

-- Server time of every write, used by the app to pull changes.
create or replace function private.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger workout_logs_touch before insert or update on public.workout_logs
  for each row execute function private.touch_updated_at();
create trigger body_weights_touch before insert or update on public.body_weights
  for each row execute function private.touch_updated_at();

-- Last write wins across devices: an update carrying an older edit time than
-- the stored row is skipped, so a phone that was offline cannot overwrite a
-- newer change made on another device.
create or replace function private.keep_newer() returns trigger
language plpgsql as $$
begin
  if new.client_updated_at < old.client_updated_at then
    return null;
  end if;
  return new;
end $$;

create trigger workout_logs_newer before update on public.workout_logs
  for each row execute function private.keep_newer();
create trigger body_weights_newer before update on public.body_weights
  for each row execute function private.keep_newer();
