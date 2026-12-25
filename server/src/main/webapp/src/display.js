import { useSyncExternalStore } from "react";
import { readStored, writeStored } from "./hooks";

/*
 * Display size: a per-browser setting for devices whose screen is read from further away than a
 * desk monitor -- an Echo Show in the kitchen, chiefly.
 *
 * THREE CHOICES. "auto" (the default), "normal" and "large", chosen in Settings, or once from a link:
 * `/app?display=large`. Typing into a URL bar on an Echo is miserable, hence the Settings entry; the
 * link stays for setting up a device from somewhere else.
 *
 * WHAT AUTO DETECTS, AND WHY SO LITTLE. Only an Echo Show: Silk that is neither a Fire tablet
 * (model codes KF…) nor a Fire TV (AFT…), which leaves the Echos. Screen size and pixel density
 * can't tell an Echo Show 8 (1280×800, ~1x) from a small laptop, and `(pointer: coarse)` matches phones
 * and iPads. A browser auto doesn't recognize (e.g., Apple's HomeView) can be set by user if needed.
 * Detection is just the default; user can change in Settings.
 *
 * WHY ZOOM AND NOT FLUENT'S TOKENS. Fluent v9's font sizes are fixed pixel tokens, which is why a
 * browser's own text-size setting barely reaches this app. Scaling those tokens would enlarge the
 * text and leave control heights, icons and hit targets where they were, because components hard-
 * code those; there is no app-wide `size` either, only a prop per component. CSS `zoom` scales all
 * of it together, the way the browser's own zoom does.
 *
 * It goes on <html>, not #root: Fluent renders dialogs, menus and popovers into portals on <body>,
 * outside #root, and they have to grow with everything else.
 *
 * A stored or linked value this build doesn't know falls back to normal.
 */

const DISPLAY_KEY = "salty.displaySize";
const PARAM = "display";

/** Zoom factor per display size. Normal is absent: it means "set no zoom at all". */
const ZOOM = { large: 1.25 };

/** The choices Settings offers, in order. */
export const DISPLAY_PREFS = ["auto", "normal", "large"];

/** True on an Echo Show's Silk: Silk, but not a Fire tablet or Fire TV. */
export function isEchoShow(ua = navigator.userAgent) {
  return /\bSilk\//.test(ua) && !/\b(KF[A-Z]{2,5}|AFT[A-Z0-9]*)\b/.test(ua);
}

/** What "auto" means in this browser. */
export function autoDisplaySize() {
  return isEchoShow() ? "large" : "normal";
}

/** The stored choice: "auto", "normal" or "large". */
export function getDisplayPref() {
  const pref = readStored(DISPLAY_KEY, "auto");
  return DISPLAY_PREFS.includes(pref) ? pref : "normal";
}

/** Stores a choice and applies it at once -- no reload. */
export function setDisplayPref(pref) {
  writeStored(DISPLAY_KEY, DISPLAY_PREFS.includes(pref) ? pref : "normal");
  applyZoom();
}

/* What is in effect now, for the few components that size themselves by it (see useDisplaySize). */
let current = "normal";
const listeners = new Set();

/**
 * The display size in effect -- "normal" or "large", auto already resolved -- and re-rendering when
 * Settings changes it. For controls that zoom alone doesn't make big enough where they are used, like
 * chef mode's scale control; nearly everything else needs nothing from this.
 */
export function useDisplaySize() {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => current,
  );
}

function applyZoom() {
  const pref = getDisplayPref();
  const size = pref === "auto" ? autoDisplaySize() : pref;
  current = size in ZOOM ? size : "normal";
  listeners.forEach((l) => l());
  const zoom = ZOOM[size];
  const root = document.documentElement;
  if (zoom) {
    root.style.zoom = String(zoom);
    // Zoom scales viewport units as well, so the app grid's `100dvh` came out 25% taller than the
    // window and the end of every scrolling pane -- the last of a recipe -- sat below the screen
    // where no scrolling could reach it. The grid divides its height by this; see App.jsx.
    root.style.setProperty("--salty-zoom", String(zoom));
    root.dataset.display = size;
  } else {
    root.style.removeProperty("zoom");
    root.style.removeProperty("--salty-zoom");
    delete root.dataset.display;
  }
}

/*
 * Fluent's dialogs cap their height at the window -- DialogSurface at 100dvh, DialogBody at 100dvh
 * less the surface's 24px padding top and bottom -- and zoom scales those viewport units just as it
 * does the grid's (App.jsx). Under Large, a tall dialog like Settings came out 25% taller than the
 * screen: its title and close button above the top edge, its last rows below the bottom, and on a
 * short screen like an Echo Show 5 most of it out of reach. Only applies while a zoom is set
 * (`html[data-display]`); otherwise Fluent's own rules stand. `.fui-DialogSurface`/`.fui-DialogBody`
 * are Fluent's published class names, and the attribute selector outranks its single-class rules.
 */
const DIALOG_FIT_CSS = `
html[data-display] .fui-DialogSurface { max-height: calc(100dvh / var(--salty-zoom)); }
html[data-display] .fui-DialogBody { max-height: calc(100dvh / var(--salty-zoom) - 48px); }
@media screen and (max-height: 359px) {
  html[data-display] .fui-DialogBody { max-height: unset; }
}`;

/**
 * Reads `?display=` if present, remembers it for this browser, and takes it back out of the
 * address bar so it isn't carried into links copied from it. Then applies whatever is remembered.
 * Runs once, before React's first render, so the first paint is already the right size.
 */
export function applyDisplaySize() {
  const style = document.createElement("style");
  style.textContent = DIALOG_FIT_CSS;
  document.head.append(style);

  const url = new URL(window.location.href);
  if (url.searchParams.has(PARAM)) {
    const asked = url.searchParams.get(PARAM)?.trim().toLowerCase() ?? "";
    writeStored(DISPLAY_KEY, DISPLAY_PREFS.includes(asked) ? asked : "normal");
    url.searchParams.delete(PARAM);
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }
  applyZoom();
}
