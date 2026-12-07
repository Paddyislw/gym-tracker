import { useRef } from "react";
import { currentUser, getDB, replace, toast } from "../lib/store.ts";
import { isReadOnly } from "../lib/mode.ts";
import { today } from "../lib/dates.ts";

export function BackupView() {
  const DB = getDB();
  const paste = useRef<HTMLTextAreaElement>(null);
  const n = Object.keys(DB.log).length;

  const download = () => {
    const t = JSON.stringify(getDB());
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([t], { type: "application/json" }));
      a.download = `gym-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      /* ignore */
    }
    toast("Backup file created");
  };
  const copy = () => {
    const t = JSON.stringify(getDB());
    navigator.clipboard &&
      navigator.clipboard.writeText(t).then(
        () => toast("Copied"),
        () => {
          paste.current!.value = t;
          toast("Copy it from the box below");
        },
      );
  };
  const restore = () => {
    try {
      const o = JSON.parse(paste.current!.value);
      if (!o.log) throw 0;
      replace({ log: o.log || {}, bw: o.bw || {} });
      toast("Restored");
    } catch {
      toast("That doesn't look like a backup");
    }
  };
  const wipe = () => {
    if (paste.current!.value.trim() == "DELETE") {
      replace({ log: {}, bw: {} });
      toast("All data cleared");
    } else toast("Type DELETE in the box first");
  };

  return (
    <>
      <div className="dayhead">
        <div>
          <h1>Backup and restore</h1>
          <p>{currentUser() ? "Your log is saved to your account and on this phone. A backup file is an extra copy." : "Your log lives only on this phone. Back it up every few weeks."}</p>
        </div>
      </div>
      <div className="panel">
        <h2>Back up</h2>
        <p className="note">{n} training days logged.</p>
        <div className="row">
          <button className="btn" type="button" id="exp" onClick={download}>
            Download backup file
          </button>
          <button className="btn alt" type="button" id="copy" onClick={copy}>
            Copy backup text
          </button>
        </div>
      </div>
      {isReadOnly() ? null : (
      <div className="panel">
        <h2>Restore</h2>
        <p className="note">
          {currentUser() ? "Choose a backup file, or paste backup text, then tap Restore. This replaces your log, on this device and in your account." : "Choose a backup file, or paste backup text, then tap Restore. This replaces what is on this device."}
        </p>
        <input
          type="file"
          id="file"
          accept="application/json,.json"
          onChange={ev => {
            const f = ev.target.files?.[0];
            if (!f) return;
            f.text().then(t => {
              paste.current!.value = t;
              toast("File loaded; tap Restore");
            });
          }}
        />
        <textarea id="paste" ref={paste} placeholder="Paste backup text here"></textarea>
        <div className="row">
          <button className="btn" type="button" id="imp" onClick={restore}>
            Restore
          </button>
          <button className="btn alt" type="button" id="wipe" onClick={wipe}>
            Clear all data
          </button>
        </div>
      </div>
      )}
    </>
  );
}
