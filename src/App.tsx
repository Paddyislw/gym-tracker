import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "./lib/types.ts";
import { findDay, getPlan } from "./lib/plan.ts";
import { today } from "./lib/dates.ts";
import { getEpoch, setToast, useDataVersion } from "./lib/store.ts";
import { Sidebar } from "./components/Sidebar.tsx";
import { Lightbox, type Photo } from "./components/Lightbox.tsx";
import { DayView } from "./views/DayView.tsx";
import { WarmUpView } from "./views/WarmUpView.tsx";
import { BodyWeightView } from "./views/BodyWeightView.tsx";
import { BackupView } from "./views/BackupView.tsx";
import { SettingsView } from "./views/SettingsView.tsx";
import { LeaderboardView } from "./views/LeaderboardView.tsx";
import { useAccountState } from "./lib/account.ts";
import { cloudEnabled } from "./lib/config.ts";
import { previewChosen, setPreview } from "./lib/mode.ts";
import { Welcome } from "./views/Welcome.tsx";
import { ImportBanner, InstallBanner, PreviewBar } from "./components/Banners.tsx";

function titleFor(view: View): string {
  if (view === "bw") return "Body weight";
  if (view === "data") return "Backup";
  if (view === "board") return "Leaderboard";
  if (view === "settings") return "Settings";
  if (typeof view == "string") return getPlan().warmups[view.slice(3)].t;
  const d = findDay(view);
  return `${d.d.slice(0, 3)}: ${d.t}`;
}

export function App() {
  useDataVersion();
  const account = useAccountState();
  const [view, setView] = useState<View>(new Date().getDay());
  const [date, setDate] = useState(today);
  const [menuOpen, setMenuOpen] = useState(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [nav, setNav] = useState(0);
  const [preview, setPreviewState] = useState(previewChosen);

  /* toast */
  const [toastText, setToastText] = useState("");
  const [toastOn, setToastOn] = useState(false);
  const toastTimer = useRef<number>(undefined);
  useEffect(() => {
    setToast(t => {
      setToastText(t);
      setToastOn(true);
      clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToastOn(false), 1800);
    });
  }, []);

  const go = useCallback((v: View) => {
    setView(v);
    if (typeof v == "number") {
      const t = new Date().getDay();
      if (v == t) setDate(today);
    }
    setMenuOpen(false);
    setNav(n => n + 1);
    window.scrollTo(0, 0);
  }, []);

  const onPhoto = useCallback((base: string, title: string, j: number) => setPhoto({ base, title, j }), []);

  // With Supabase connected, signing in comes first; "Look around first" opens a read-only preview.
  if (cloudEnabled && !account.uid && !preview)
    return (
      <>
        <Welcome
          onPreview={() => {
            setPreview(true);
            setPreviewState(true);
            go(new Date().getDay());
          }}
        />
        <div className={"toast" + (toastOn ? " show" : "")} id="toast" role="status">
          {toastText}
        </div>
        <InstallBanner />
      </>
    );
  const leavePreview = () => {
    setPreview(false);
    setPreviewState(false);
  };

  let content;
  if (view === "bw") content = <BodyWeightView />;
  else if (view === "data") content = <BackupView />;
  else if (view === "settings") content = <SettingsView />;
  else if (view === "board") content = <LeaderboardView goSettings={() => go("settings")} />;
  else if (typeof view == "string") content = <WarmUpView wkey={view.slice(3)} onPhoto={onPhoto} />;
  else
    content = (
      <DayView
        dayId={view}
        date={date}
        setDate={setDate}
        goWarmup={k => go(`wu-${k}`)}
        onPhoto={onPhoto}
      />
    );

  return (
    <>
      <div className="app">
        <div className={"scrim" + (menuOpen ? " open" : "")} id="scrim" onClick={() => setMenuOpen(false)}></div>
        <aside className={"side" + (menuOpen ? " open" : "")} id="side" aria-label="Days">
          <div className="brand">
            <i>G</i>
            <b>Gym Tracker</b>
          </div>
          <Sidebar view={view} date={date} go={go} />
        </aside>
        <div>
          <header className="topbar">
            <button
              type="button"
              id="menu"
              aria-controls="side"
              aria-expanded={menuOpen}
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
            <span id="toptitle">{titleFor(view)}</span>
          </header>
          <main id="main" key={`${nav}|${getEpoch()}|${account.profile?.plan_id ?? ""}`}>
            {cloudEnabled && !account.uid ? <PreviewBar onSignIn={leavePreview} /> : null}
            {account.uid ? <ImportBanner uid={account.uid} /> : null}
            {content}
          </main>
        </div>
      </div>
      <div className={"toast" + (toastOn ? " show" : "")} id="toast" role="status">
        {toastText}
      </div>
      <Lightbox photo={photo} setPhoto={setPhoto} />
      {cloudEnabled ? <InstallBanner /> : null}
    </>
  );
}
