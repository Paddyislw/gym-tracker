// pin-auth: username + 4-digit PIN sign-in with lockout, for Gym Tracker.
//
// Every account is a normal Supabase Auth user with a hidden email
// (<username>@<PIN_EMAIL_DOMAIN>) and a long random password nobody sees.
// The PIN is checked here (bcrypt, 5 wrong tries = 15 minute lock), then the
// function hands back a one-time token that the app exchanges for a session
// with supabase.auth.verifyOtp({ token_hash, type: "email" }).
//
// Deploy with "Verify JWT" turned OFF (the app calls it before signing in).
// Uses the SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY secrets that Supabase
// provides to every Edge Function.
//
// Actions (POST JSON):
//   { action: "signup", username, pin, plan?: "paddy-v1" } -> { token_hash }
//   { action: "login", username, pin }                     -> { token_hash }
//   { action: "change_pin", pin, new_pin } + Authorization: Bearer <access token> -> { ok: true }
import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const domain = Deno.env.get("PIN_EMAIL_DOMAIN") ?? "users.gymtracker.invalid";
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => reply(status, { error, ...extra });

const USERNAME = /^[A-Za-z0-9_]{3,20}$/;
const PIN = /^[0-9]{4}$/;
const emailFor = (username: string) => `${username.toLowerCase()}@${domain}`;

function randomPassword() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b));
}

async function tokenFor(email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) throw error ?? new Error("no token");
  return data.properties.hashed_token;
}

async function signup(username: string, pin: string, planSlug: string) {
  if (!USERNAME.test(username)) return fail(400, "Usernames are 3 to 20 letters, numbers or underscores.");
  if (!PIN.test(pin)) return fail(400, "The PIN must be 4 digits.");
  const { data: free, error: e1 } = await admin.rpc("username_available", { p_username: username });
  if (e1) throw e1;
  if (!free) return fail(409, "That username is taken.");
  const { data: plan } = await admin.from("plans").select("id").eq("slug", planSlug).eq("is_active", true).maybeSingle();

  const { data: created, error: e2 } = await admin.auth.admin.createUser({
    email: emailFor(username),
    password: randomPassword(),
    email_confirm: true,
    user_metadata: { username },
  });
  if (e2 || !created.user) {
    if (e2 && /already/i.test(e2.message)) return fail(409, "That username is taken.");
    throw e2 ?? new Error("createUser failed");
  }
  const id = created.user.id;
  try {
    const { error: e3 } = await admin.from("profiles").insert({ id, username, plan_id: plan?.id ?? null });
    if (e3) throw e3;
    const { error: e4 } = await admin.rpc("pin_set", { p_user: id, p_pin: pin });
    if (e4) throw e4;
    return reply(200, { token_hash: await tokenFor(emailFor(username)) });
  } catch (err) {
    await admin.auth.admin.deleteUser(id); // undo, so the username is free again
    if (String((err as { message?: string })?.message ?? err).includes("profiles_username_lower"))
      return fail(409, "That username is taken.");
    throw err;
  }
}

async function login(username: string, pin: string) {
  if (!USERNAME.test(username) || !PIN.test(pin)) return fail(401, "Wrong username or PIN.");
  const { data, error } = await admin.rpc("pin_verify", { p_username: username, p_pin: pin });
  if (error) throw error;
  const row = (data as { user_id: string | null; status: string; locked_until: string | null }[])[0];
  if (row.status === "locked")
    return fail(423, "Too many wrong PINs. Try again in 15 minutes.", { locked_until: row.locked_until });
  if (row.status !== "ok" || !row.user_id) return fail(401, "Wrong username or PIN.");
  const { data: u, error: e2 } = await admin.auth.admin.getUserById(row.user_id);
  if (e2 || !u.user?.email) throw e2 ?? new Error("user has no email");
  return reply(200, { token_hash: await tokenFor(u.user.email) });
}

async function changePin(req: Request, pin: string, newPin: string) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error } = await admin.auth.getUser(jwt);
  if (error || !who.user) return fail(401, "Please sign in again.");
  if (!PIN.test(newPin)) return fail(400, "The PIN must be 4 digits.");
  const { data: prof } = await admin.from("profiles").select("username").eq("id", who.user.id).maybeSingle();
  if (!prof) return fail(404, "No profile for this account.");
  const { data, error: e2 } = await admin.rpc("pin_verify", { p_username: prof.username, p_pin: pin });
  if (e2) throw e2;
  const row = (data as { status: string; locked_until: string | null }[])[0];
  if (row.status === "locked") return fail(423, "Too many wrong PINs. Try again in 15 minutes.");
  if (row.status !== "ok") return fail(401, "Your current PIN is wrong.");
  const { error: e3 } = await admin.rpc("pin_set", { p_user: who.user.id, p_pin: newPin });
  if (e3) throw e3;
  return reply(200, { ok: true });
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail(405, "POST only");
  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return fail(400, "Bad request");
  }
  const username = String(body.username ?? "").trim();
  const pin = String(body.pin ?? "");
  try {
    switch (body.action) {
      case "signup":
        return await signup(username, pin, String(body.plan ?? "paddy-v1"));
      case "login":
        return await login(username, pin);
      case "change_pin":
        return await changePin(req, pin, String(body.new_pin ?? ""));
      default:
        return fail(400, "Unknown action");
    }
  } catch (err) {
    console.error(err);
    return fail(500, "Something went wrong. Please try again.");
  }
});
