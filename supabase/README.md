# Supabase setup

One-time setup for the multi-user version. Everything here runs on Supabase's free tier.

## 1. Database

In the Supabase dashboard, open **SQL Editor** and run these files in order, one at a time (paste the whole file, then Run):

1. `migrations/001_schema.sql`: tables
2. `migrations/002_rls.sql`: row-level security and the PIN helpers
3. `migrations/003_leaderboard.sql`: leaderboard functions
4. `migrations/004_seed_paddy_v1.sql`: the "Paddy Workout V1" plan

## 2. PIN sign-in function

1. Open **Edge Functions**, choose **Deploy a new function**, then **Via Editor**.
2. Name it `pin-auth` and paste the contents of `functions/pin-auth/index.ts`.
3. In the function's settings, turn **Verify JWT** off (the app calls it before anyone is signed in), then deploy.

## 3. Auth settings

- **Authentication → Sign In / Providers → Email**: leave email enabled, turn **Confirm email** off. No emails are ever sent.
- Google linking comes later: it needs **Allow manual linking** turned on at that point.

## 4. Keys for the app

From **Project Settings → API**, copy the **Project URL** and the **publishable** (or `anon`) key. Both are public by design. Never share the `service_role` / secret key.

In Vercel, add them as environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then redeploy.

## Admin jobs

- Reset a friend's PIN (SQL Editor): `select public.admin_reset_pin('their_username', '1234');`
- Add a new plan: insert a row into `plans` with a new `slug`, `name`, `version` and the plan JSON in `data` (same shape as `src/plans/paddy-v1.json` without `slug`, `name`, `version`).

## Tests

`supabase/tests/run.sh` runs the migrations and checks (RLS, PIN lockout, leaderboard numbers) on a local Postgres 16:

```
PGHOST=/tmp PGPORT=5499 PGUSER=postgres sh supabase/tests/run.sh
```
