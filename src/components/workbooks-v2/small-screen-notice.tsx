"use client";

import { useEffect, useState } from "react";
import { MonitorSmartphone } from "lucide-react";

/** The narrowest screen the workbook grid is designed for (WB2-081; Workbooks PRD UX-6). */
export const FULL_GRID_WIDTH = 1280;
/** Fractional widths, as zooming gives, count as narrower. */
export const NARROW_QUERY = `(max-width: ${FULL_GRID_WIDTH - 0.02}px)`;
export const SMALL_SCREEN_NOTICE = `Workbooks are best experienced on a screen ${FULL_GRID_WIDTH}px or wider. Please use a larger screen for the full grid experience.`;

/** True while the window is narrower than the grid is designed for, following it as it is resized or turned. */
export function useNarrowScreen(): boolean {
  // Not known until the browser is asked, so nothing is claimed while rendering on the server.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(NARROW_QUERY);
    const read = () => setNarrow(query.matches);
    read();
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  return narrow;
}

/** A line above the page. It takes no focus, covers nothing and changes nothing else. */
export function SmallScreenNotice() {
  if (!useNarrowScreen()) return null;
  return (
    <div role="note" className="mb-4 flex items-start gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm">
      <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <p>{SMALL_SCREEN_NOTICE}</p>
    </div>
  );
}
