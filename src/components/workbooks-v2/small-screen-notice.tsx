"use client";

import { MonitorSmartphone } from "lucide-react";
import { FULL_GRID_WIDTH, useNarrowScreen } from "@/lib/use-narrow-screen";

export { FULL_GRID_WIDTH, NARROW_QUERY, useNarrowScreen } from "@/lib/use-narrow-screen";

export const SMALL_SCREEN_NOTICE = `On screens narrower than ${FULL_GRID_WIDTH}px, workbooks are view-only. You can look, search, filter, sort and export. To edit or run anything, use a wider window or screen.`;

/** A line above the page, saying why nothing can be changed. It takes no focus and covers nothing. */
export function SmallScreenNotice() {
  if (!useNarrowScreen()) return null;
  return (
    <div role="note" className="mb-4 flex items-start gap-3 rounded-lg border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm">
      <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      <p>{SMALL_SCREEN_NOTICE}</p>
    </div>
  );
}
