// Who may change data. With Supabase connected, the app opens on the sign-in
// screen; people who choose to look around first get a read-only preview.
import { cloudEnabled } from "./config.ts";
import { currentUser } from "./store.ts";

const PREVIEW = "gymtracker.preview";

/** True when nothing may be logged or changed: Supabase is on and nobody is signed in. */
export const isReadOnly = () => cloudEnabled && !currentUser();

export const previewChosen = () => {
  try {
    return sessionStorage.getItem(PREVIEW) === "1";
  } catch {
    return false;
  }
};
export const setPreview = (on: boolean) => {
  try {
    if (on) sessionStorage.setItem(PREVIEW, "1");
    else sessionStorage.removeItem(PREVIEW);
  } catch {
    /* ignore */
  }
};
