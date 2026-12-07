import { SignInPanel } from "./SettingsView.tsx";

/** First screen when Supabase is connected and nobody is signed in. */
export function Welcome({ onPreview }: { onPreview: () => void }) {
  return (
    <div className="welcome">
      <div className="brand">
        <i>G</i>
        <b>Gym Tracker</b>
      </div>
      <p className="note">Your plan, your targets and your log, synced across your devices, with a friendly leaderboard.</p>
      <SignInPanel />
      <div className="panel">
        <h2>Just looking?</h2>
        <p className="note">See the plan, warm-ups, photos and videos. You can't log anything until you sign in.</p>
        <div className="row">
          <button className="btn alt" type="button" onClick={onPreview}>
            Look around first
          </button>
        </div>
      </div>
    </div>
  );
}
