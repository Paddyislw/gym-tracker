import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AUTH_STORAGE_KEY, SUPABASE_KEY, SUPABASE_URL, cloudEnabled } from "./config.ts";

let client: SupabaseClient | null = null;

/** The Supabase client, or null when the app has no Supabase project set. */
export function sb(): SupabaseClient | null {
  if (!cloudEnabled) return null;
  if (!client)
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_STORAGE_KEY, detectSessionInUrl: true },
    });
  return client;
}

/** The signed-in user id stored on this device, read without waiting for the network. */
export function storedUserId(): string | null {
  if (!cloudEnabled) return null;
  try {
    const s = JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || "null");
    return s?.user?.id ?? null;
  } catch {
    return null;
  }
}
