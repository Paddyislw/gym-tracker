// Sign-in state, profile and plans for the signed-in account.
import { useSyncExternalStore } from "react";
import { sb, storedUserId } from "./supabase.ts";
import { cloudEnabled } from "./config.ts";
import { switchAccount, userKey } from "./store.ts";
import type { Plan } from "./types.ts";

export interface Profile {
  id: string;
  username: string;
  display_name: string | null;
  plan_id: string | null;
  share_bodyweight: boolean;
}
export interface PlanRow {
  id: string;
  slug: string;
  name: string;
  version: number;
  data: Omit<Plan, "slug" | "name" | "version">;
}

interface AccountState {
  uid: string | null;
  profile: Profile | null;
  plans: PlanRow[];
}

const PLANS_KEY = "gymtracker.plans";
const readJSON = <T,>(k: string, f: T): T => {
  try {
    const s = localStorage.getItem(k);
    return s ? (JSON.parse(s) as T) : f;
  } catch {
    return f;
  }
};

let state: AccountState = { uid: null, profile: null, plans: readJSON<PlanRow[]>(PLANS_KEY, []) };
const listeners = new Set<() => void>();
function set(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
}
export const getAccount = () => state;
export function useAccountState() {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => state,
  );
}

function enter(uid: string | null) {
  switchAccount(uid);
  set({ uid, profile: uid ? readJSON<Profile | null>(userKey(uid) + ".profile", null) : null });
}

/** Called once at start-up, before the first render. */
export function initAccount(onSignedIn: () => void) {
  if (!cloudEnabled) return;
  enter(storedUserId());
  const client = sb()!;
  client.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id ?? null;
    if (uid !== state.uid) enter(uid);
    if (uid && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
      // network work outside the auth callback
      setTimeout(() => {
        loadProfile();
        loadPlans();
        onSignedIn();
      }, 0);
    }
  });
}

export async function loadProfile() {
  const client = sb();
  if (!client || !state.uid) return;
  const { data } = await client
    .from("profiles")
    .select("id, username, display_name, plan_id, share_bodyweight")
    .eq("id", state.uid)
    .maybeSingle();
  if (data) {
    localStorage.setItem(userKey(state.uid) + ".profile", JSON.stringify(data));
    set({ profile: data as Profile });
  }
}

export async function loadPlans(): Promise<PlanRow[]> {
  const client = sb();
  if (!client) return state.plans;
  const { data, error } = await client.from("plans").select("id, slug, name, version, data").order("name");
  if (!error && data) {
    localStorage.setItem(PLANS_KEY, JSON.stringify(data));
    set({ plans: data as PlanRow[] });
  }
  return state.plans;
}

export async function updateProfile(patch: Partial<Pick<Profile, "share_bodyweight" | "display_name" | "plan_id">>) {
  const client = sb();
  if (!client || !state.uid) throw new Error("Not signed in");
  const { data, error } = await client
    .from("profiles")
    .update(patch)
    .eq("id", state.uid)
    .select("id, username, display_name, plan_id, share_bodyweight")
    .single();
  if (error) throw new Error(navigator.onLine ? "Couldn't save the setting. Try again." : "You're offline. Try again when connected.");
  localStorage.setItem(userKey(state.uid) + ".profile", JSON.stringify(data));
  set({ profile: data as Profile });
}

/* ---------- PIN sign-in ---------- */

async function callPinAuth(body: Record<string, string>, accessToken?: string): Promise<Record<string, string>> {
  const client = sb()!;
  const { data, error } = await client.functions.invoke("pin-auth", {
    body,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
  if (error) {
    let msg = navigator.onLine ? "Couldn't reach the server. Try again." : "You're offline. Connect to sign in.";
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const j = await ctx.json();
        if (j?.error) msg = j.error;
      } catch {
        /* keep the generic message */
      }
    }
    throw new Error(msg);
  }
  return data as Record<string, string>;
}

async function useToken(token_hash: string) {
  const { error } = await sb()!.auth.verifyOtp({ token_hash, type: "email" });
  if (error) throw new Error("Couldn't finish signing in. Try again.");
}

export async function signIn(username: string, pin: string) {
  const r = await callPinAuth({ action: "login", username: username.trim(), pin });
  await useToken(r.token_hash);
}

export async function signUp(username: string, pin: string) {
  const r = await callPinAuth({ action: "signup", username: username.trim(), pin, plan: "paddy-v1" });
  await useToken(r.token_hash);
}

export async function changePin(pin: string, newPin: string) {
  const { data } = await sb()!.auth.getSession();
  if (!data.session) throw new Error("Please sign in again.");
  await callPinAuth({ action: "change_pin", pin, new_pin: newPin }, data.session.access_token);
}

export async function signOut() {
  await sb()?.auth.signOut({ scope: "local" });
  enter(null);
}
