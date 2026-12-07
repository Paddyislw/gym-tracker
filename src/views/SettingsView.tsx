import { useRef, useState } from "react";
import { changePin, signIn, signOut, signUp, updateProfile, useAccountState } from "../lib/account.ts";
import { syncNow, useSyncStatus } from "../lib/sync.ts";
import { legacyData, mergeIn, outboxCount, toast, userKey } from "../lib/store.ts";
import type { Data } from "../lib/types.ts";

const PIN = /^[0-9]{4}$/;

function ago(t: number | null) {
  if (!t) return "not yet";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}

export function SignInPanel() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const u = useRef<HTMLInputElement>(null),
    p = useRef<HTMLInputElement>(null),
    p2 = useRef<HTMLInputElement>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const username = u.current!.value.trim(),
      pin = p.current!.value;
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return setErr("Usernames are 3 to 20 letters, numbers or underscores.");
    if (!PIN.test(pin)) return setErr("The PIN is 4 digits.");
    if (mode == "up" && pin !== p2.current!.value) return setErr("The two PINs don't match.");
    setErr("");
    setBusy(true);
    try {
      if (mode == "in") await signIn(username, pin);
      else await signUp(username, pin);
      toast(mode == "in" ? "Signed in" : "Account created");
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="panel">
      <h2>{mode == "in" ? "Sign in" : "Create an account"}</h2>
      <p className="note">
        {mode == "in"
          ? "Sign in to save your log to your account, use it on more than one device and join the leaderboard."
          : "Pick a username your friends will see on the leaderboard, and a 4-digit PIN. You stay signed in on this device."}
      </p>
      <form className="row" onSubmit={submit}>
        <label>
          Username
          <input ref={u} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={20} />
        </label>
        <label>
          PIN
          <input
            ref={p}
            type="password"
            inputMode="numeric"
            autoComplete={mode == "in" ? "current-password" : "new-password"}
            maxLength={4}
            pattern="[0-9]*"
          />
        </label>
        {mode == "up" ? (
          <label>
            PIN again
            <input ref={p2} type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} pattern="[0-9]*" />
          </label>
        ) : null}
        <button className="btn" type="submit" disabled={busy}>
          {busy ? "Please wait" : mode == "in" ? "Sign in" : "Create account"}
        </button>
      </form>
      {err ? <p className="tip">{err}</p> : null}
      <p className="note">
        {mode == "in" ? "New here? " : "Already have an account? "}
        <button
          type="button"
          className="wulink"
          onClick={() => {
            setMode(mode == "in" ? "up" : "in");
            setErr("");
          }}
        >
          {mode == "in" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}

function countData(d: Data) {
  return { days: Object.keys(d.log || {}).length, bw: Object.keys(d.bw || {}).length };
}

function ImportPanel({ uid }: { uid: string }) {
  const flag = userKey(uid) + ".imported";
  const [done, setDone] = useState(() => localStorage.getItem(flag) === "1");
  const paste = useRef<HTMLTextAreaElement>(null);
  const local = legacyData();
  const n = countData(local);
  const run = (src: Data, what: string) => {
    const changed = mergeIn(src);
    localStorage.setItem(flag, "1");
    setDone(true);
    toast(changed ? `Imported ${what}` : "Nothing new to import");
    void syncNow();
  };
  return (
    <div className="panel">
      <h2>Import your old log</h2>
      {n.days || n.bw ? (
        <>
          <p className="note">
            This device has {n.days} training days and {n.bw} body weight entries from before you signed in.
            {done ? " You've imported them already; importing again just overwrites the same days." : ""}
          </p>
          <div className="row">
            <button className="btn" type="button" onClick={() => run(local, `${n.days} training days`)}>
              Import {n.days} training days from this device
            </button>
          </div>
        </>
      ) : (
        <p className="note">No log from before signing in on this device.</p>
      )}
      <p className="note">Or choose a backup file, or paste backup text, then tap Import backup. Your account keeps everything else.</p>
      <input
        type="file"
        accept="application/json,.json"
        onChange={ev => {
          const f = ev.target.files?.[0];
          if (f) f.text().then(t => (paste.current!.value = t));
        }}
      />
      <textarea ref={paste} placeholder="Paste backup text here"></textarea>
      <div className="row">
        <button
          className="btn alt"
          type="button"
          onClick={() => {
            try {
              const o = JSON.parse(paste.current!.value);
              if (!o.log) throw 0;
              const c = countData(o);
              run({ log: o.log || {}, bw: o.bw || {} }, `${c.days} training days`);
              paste.current!.value = "";
            } catch {
              toast("That doesn't look like a backup");
            }
          }}
        >
          Import backup
        </button>
      </div>
    </div>
  );
}

function AccountPanel() {
  const { profile } = useAccountState();
  const sync = useSyncStatus();
  const [pinOpen, setPinOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const oldPin = useRef<HTMLInputElement>(null),
    newPin = useRef<HTMLInputElement>(null);
  const waiting = outboxCount();
  const syncText =
    sync.state == "syncing"
      ? "Syncing..."
      : sync.state == "offline"
        ? `Offline. ${waiting ? `${waiting} change${waiting == 1 ? "" : "s"} saved on this phone, waiting to sync.` : "Everything is saved on this phone."}`
        : sync.state == "error"
          ? `Couldn't sync (${sync.error}). Your changes are safe on this phone and will be sent later.`
          : waiting
            ? `${waiting} change${waiting == 1 ? "" : "s"} waiting to sync.`
            : `All changes saved to your account. Last synced ${ago(sync.lastSyncedAt)}.`;
  return (
    <div className="panel">
      <h2>Account</h2>
      <p className="note">
        Signed in as <b>{profile?.username ?? "..."}</b>.
      </p>
      <p className="note">{syncText}</p>
      <div className="row">
        <button className="btn alt" type="button" onClick={() => void syncNow()}>
          Sync now
        </button>
        <button className="btn alt" type="button" onClick={() => setPinOpen(!pinOpen)}>
          Change PIN
        </button>
        <button
          className="btn alt"
          type="button"
          onClick={async () => {
            if (outboxCount() && !confirmSignOut()) return;
            await signOut();
            toast("Signed out");
          }}
        >
          Sign out
        </button>
      </div>
      {pinOpen ? (
        <form
          className="row"
          onSubmit={async e => {
            e.preventDefault();
            if (!PIN.test(newPin.current!.value)) return setMsg("The new PIN must be 4 digits.");
            try {
              await changePin(oldPin.current!.value, newPin.current!.value);
              setMsg("");
              setPinOpen(false);
              toast("PIN changed");
            } catch (x) {
              setMsg(x instanceof Error ? x.message : String(x));
            }
          }}
        >
          <label>
            Current PIN
            <input ref={oldPin} type="password" inputMode="numeric" maxLength={4} autoComplete="current-password" />
          </label>
          <label>
            New PIN
            <input ref={newPin} type="password" inputMode="numeric" maxLength={4} autoComplete="new-password" />
          </label>
          <button className="btn" type="submit">
            Save PIN
          </button>
        </form>
      ) : null}
      {msg ? <p className="tip">{msg}</p> : null}
    </div>
  );
}

let signOutArmed = 0;
function confirmSignOut() {
  // second tap within 5 s confirms; avoids a blocking browser dialog
  if (Date.now() - signOutArmed < 5000) return true;
  signOutArmed = Date.now();
  toast("Some changes haven't synced yet. Tap Sign out again to sign out anyway.");
  return false;
}

function SharingPanel() {
  const { profile } = useAccountState();
  const [busy, setBusy] = useState(false);
  const on = !!profile?.share_bodyweight;
  return (
    <div className="panel">
      <h2>Body weight sharing</h2>
      <p className="note">
        Off by default. When on, friends see how many kg your body weight changed since you started and this month,
        never the weight itself. Turning it off hides your numbers again, past ones included.
      </p>
      <label className="row" style={{ alignItems: "center", gap: 12 }}>
        <input
          type="checkbox"
          checked={on}
          disabled={busy || !profile}
          onChange={async e => {
            setBusy(true);
            try {
              await updateProfile({ share_bodyweight: e.target.checked });
              toast(e.target.checked ? "Sharing body weight change" : "Body weight hidden");
            } catch (x) {
              toast(x instanceof Error ? x.message : String(x));
            } finally {
              setBusy(false);
            }
          }}
          style={{ width: 24, height: 24 }}
        />
        <span>Share my body weight change on the leaderboard</span>
      </label>
    </div>
  );
}

function PlanPanel() {
  const { profile, plans } = useAccountState();
  const [busy, setBusy] = useState(false);
  const currentId = profile?.plan_id ?? plans.find(p => p.slug === "paddy-v1")?.id;
  return (
    <div className="panel">
      <h2>Plan</h2>
      <p className="note">
        Pick the plan you follow. Switching never deletes anything: each plan keeps its own history, and switching back
        brings it back. A new plan starts each exercise at the weight you last used for it.
      </p>
      {plans.length ? (
        plans.map(p => (
          <label className="row" key={p.id} style={{ alignItems: "center", gap: 12 }}>
            <input
              type="radio"
              name="plan"
              checked={p.id === currentId}
              disabled={busy}
              style={{ width: 22, height: 22 }}
              onChange={async () => {
                setBusy(true);
                try {
                  await updateProfile({ plan_id: p.id });
                  toast(`Now following ${p.name}`);
                } catch (x) {
                  toast(x instanceof Error ? x.message : String(x));
                } finally {
                  setBusy(false);
                }
              }}
            />
            <span>
              <b>{p.name}</b>
              {p.version > 1 ? ` (version ${p.version})` : ""}: {p.data.days.filter(d => d.items.length).length} training days a week
            </span>
          </label>
        ))
      ) : (
        <p className="note">You're following <b>Paddy Workout V1</b>. Other plans appear here once you're online.</p>
      )}
    </div>
  );
}

export function SettingsView() {
  const { uid } = useAccountState();
  return (
    <>
      <div className="dayhead">
        <div>
          <h1>Settings</h1>
          <p>{uid ? "Your account, plan and sharing." : "Sign in to sync your log and see the leaderboard."}</p>
        </div>
      </div>
      {uid ? (
        <>
          <AccountPanel />
          <PlanPanel />
          <SharingPanel />
          <ImportPanel uid={uid} />
        </>
      ) : (
        <SignInPanel />
      )}
    </>
  );
}
