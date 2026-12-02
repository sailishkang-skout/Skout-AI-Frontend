import { useSyncExternalStore } from "react";

/** The narrowest screen workbooks can be edited on (WB2-081; Workbooks PRD UX-6). */
export const FULL_GRID_WIDTH = 1280;
/** Fractional widths, as zooming gives, count as narrower. */
export const NARROW_QUERY = `(max-width: ${FULL_GRID_WIDTH - 0.02}px)`;

const media = () => (typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(NARROW_QUERY) : null);
const subscribe = (changed: () => void) => {
  const query = media();
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
};

/**
 * True while the window is narrower than workbooks are edited on, following it as it is resized or turned. Read from
 * the browser as soon as it draws, so editing is never offered first and taken away afterwards. Not known while
 * rendering on the server, so nothing is claimed there.
 */
export const useNarrowScreen = (): boolean => useSyncExternalStore(subscribe, () => media()?.matches ?? false, () => false);
