import { readStored, writeStored } from "./hooks";

/*
 * Display size: a per-browser switch for devices whose screen is read from further away than a
 * desk monitor -- an Echo Show in the kitchen, chiefly.
 *
 * WHY A FLAG AND NOT DETECTION. Silk does say "Silk/" in its user agent, but so do Fire tablets and
 * Fire TV, Amazon renames its device codes freely, and every new browser (Apple's HomeView, say)
 * would need its own rule. Media queries like `(pointer: coarse)` match every phone and iPad. So
 * the device is told once instead: open `/app?display=large` on it, and that browser remembers.
 * `?display=normal` -- or any other value -- puts it back. Nothing is guessed, so nothing is wrong.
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
 * Only "large" exists today. Anything else is normal, so a future "compact" is one more entry
 * here, and a value from a newer build read by an older one falls back to normal, not to nothing.
 */

const DISPLAY_KEY = "salty.displaySize";
const PARAM = "display";

/** Zoom factor per display size. Normal is absent: it means "set no zoom at all". */
const ZOOM = { large: 1.25 };

/**
 * Reads `?display=` if present, remembers it for this browser, and takes it back out of the
 * address bar so it isn't carried into links copied from it. Then applies whatever is remembered.
 * Runs once, before React's first render, so the first paint is already the right size.
 */
export function applyDisplaySize() {
  const url = new URL(window.location.href);
  if (url.searchParams.has(PARAM)) {
    const asked = url.searchParams.get(PARAM)?.trim().toLowerCase() ?? "";
    writeStored(DISPLAY_KEY, asked in ZOOM ? asked : "normal");
    url.searchParams.delete(PARAM);
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }

  const size = readStored(DISPLAY_KEY, "normal");
  const zoom = ZOOM[size];
  const root = document.documentElement;
  if (zoom) {
    root.style.zoom = String(zoom);
    // Zoom scales viewport units as well, so the app grid's `100dvh` came out 25% taller than the
    // window and the end of every scrolling pane -- the last of a recipe -- sat below the screen
    // where no scrolling could reach it. The grid divides its height by this; see App.jsx.
    root.style.setProperty("--salty-zoom", String(zoom));
    root.dataset.display = size;
  }
}
