import { useState } from "react";
import { dismiss, promptInstall, useInstall } from "../lib/install.ts";
import { legacyData, mergeIn, toast, userKey } from "../lib/store.ts";
import { syncNow } from "../lib/sync.ts";

const ShareIcon = () => (
  <svg width="20" height="22" viewBox="0 0 20 24" aria-hidden="true" style={{ verticalAlign: "-4px" }}>
    <path d="M10 2v13M5.5 6.5 10 2l4.5 4.5" fill="none" stroke="#2f6fe0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M6 10H3.5v12h13V10H14" fill="none" stroke="#2f6fe0" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);
const AddIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" style={{ verticalAlign: "-4px" }}>
    <rect x="2" y="2" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path d="M10 6v8M6 10h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** Install the app: a real Install button where the browser allows it
 *  (Android, desktop Chrome/Edge), a two-step guide on iPhone and iPad.
 *  Hidden once installed, and never shown again after "Not now". */
export function InstallBanner({ force = false, onClose }: { force?: boolean; onClose?: () => void }) {
  const { standalone, android, ios, dismissed } = useInstall();
  if (standalone || (!android && !ios) || (dismissed && !force)) return null;
  const close = () => {
    if (!force) dismiss();
    onClose?.();
  };
  if (android)
    return (
      <div className="install" role="dialog" aria-label="Install Gym Tracker">
        <img src="/icon-192.png" alt="" width="44" height="44" />
        <div className="install-text">
          <b>Install Gym Tracker</b>
          <span>Opens like an app from your home screen and works offline.</span>
        </div>
        <div className="install-actions">
          <button
            className="btn"
            type="button"
            onClick={async () => {
              const ok = await promptInstall();
              if (ok) toast("Installing");
              onClose?.();
            }}
          >
            Install
          </button>
          <button className="btn alt" type="button" onClick={close}>
            Not now
          </button>
        </div>
      </div>
    );
  return (
    <div className="install ios" role="dialog" aria-label="Add Gym Tracker to your home screen">
      <img src="/apple-touch-icon.png" alt="" width="44" height="44" />
      <div className="install-text">
        <b>Add Gym Tracker to your home screen</b>
        <ol>
          <li>
            Tap <ShareIcon /> <b>Share</b> in Safari's toolbar (on newer iPhones it's under <b>&middot;&middot;&middot;</b>).
          </li>
          <li>
            Choose <AddIcon /> <b>Add to Home Screen</b>, then <b>Add</b>.
          </li>
        </ol>
      </div>
      <div className="install-actions">
        <button className="btn alt" type="button" onClick={close}>
          {force ? "Close" : "Not now"}
        </button>
      </div>
      <span className="install-arrow" aria-hidden="true">
        &#8595;
      </span>
    </div>
  );
}

/** Shown on every screen while looking around without signing in. */
export function PreviewBar({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="preview-bar">
      <span>
        <b>Preview.</b> You can look around, but sign in to log workouts and body weight.
      </span>
      <button className="btn" type="button" onClick={onSignIn}>
        Sign in
      </button>
    </div>
  );
}

/** After signing in on a phone that has a log from before: offer to import it. */
export function ImportBanner({ uid }: { uid: string }) {
  const flag = userKey(uid) + ".imported";
  const [hidden, setHidden] = useState(() => localStorage.getItem(flag) === "1" || sessionStorage.getItem(flag) === "1");
  if (hidden) return null;
  const local = legacyData();
  const days = Object.keys(local.log || {}).length,
    bw = Object.keys(local.bw || {}).length;
  if (!days && !bw) return null;
  return (
    <div className="preview-bar">
      <span>
        This phone has <b>{days} training days</b>
        {bw ? ` and ${bw} body weight entries` : ""} from before you signed in. Add them to your account?
      </span>
      <button
        className="btn"
        type="button"
        onClick={() => {
          const n = mergeIn(local);
          localStorage.setItem(flag, "1");
          setHidden(true);
          toast(n ? `Imported ${days} training days` : "Already in your account");
          void syncNow();
        }}
      >
        Import
      </button>
      <button
        className="btn alt"
        type="button"
        onClick={() => {
          sessionStorage.setItem(flag, "1");
          setHidden(true);
        }}
      >
        Not now
      </button>
    </div>
  );
}
