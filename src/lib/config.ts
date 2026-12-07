/** Supabase project settings, from Vercel environment variables. Both are
 *  public by design. When they are missing, the app runs exactly as the
 *  original single-device app: no sign-in, no sync, no leaderboard. */
export const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? "";
export const SUPABASE_KEY = (import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";
export const cloudEnabled = !!(SUPABASE_URL && SUPABASE_KEY);
export const AUTH_STORAGE_KEY = "gymtracker.auth";
export const DEFAULT_PLAN = "paddy-v1";
