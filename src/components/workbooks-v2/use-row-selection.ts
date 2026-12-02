import { useCallback, useMemo, useState } from "react";
import type { WorkbookRow } from "@/lib/workbooks-v2-rows";

type Chosen = { workbookId: string; all: boolean; ids: Set<number> };
const none = (workbookId: string): Chosen => ({ workbookId, all: false, ids: new Set() });

/**
 * Selected rows, kept by row id, so they stay selected when rows move, are filtered out or are read again. Ticking the
 * header selects every row the grid shows, including those not loaded.
 */
export function useRowSelection(workbookId: string, rowAt: (index: number) => WorkbookRow | undefined, indexOf: (rowId: number) => number | undefined, total: number, version: string) {
  const [state, setState] = useState<Chosen>(() => none(workbookId));
  const chosen = state.workbookId === workbookId ? state : none(workbookId);

  /** The grid positions to tick. */
  const indices = useMemo(
    () => {
      if (chosen.all) return Array.from({ length: total }, (_, i) => i);
      return Array.from(chosen.ids)
        .map(indexOf)
        .filter((i): i is number => i !== undefined)
        .sort((a, b) => a - b);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `indexOf` changes with `version`
    [chosen, total, version]
  );

  /** The positions now ticked in the grid. Returns how many could not be selected because they have not loaded. */
  const change = useCallback(
    (next: number[]) => {
      if (total > 1 && next.length >= total) {
        setState({ workbookId, all: true, ids: new Set() });
        return 0;
      }
      const now = new Set(next);
      const before = new Set(indices);
      // Rows ticked earlier that are not loaded now have no position, and stay ticked.
      const ids = new Set(chosen.all ? [] : Array.from(chosen.ids));
      let unknown = 0;
      for (const index of Array.from(before)) {
        const row = rowAt(index);
        if (!now.has(index) && row) ids.delete(row.id);
      }
      for (const index of next) {
        if (before.has(index) && !chosen.all) continue;
        const row = rowAt(index);
        if (row) ids.add(row.id);
        else unknown += 1;
      }
      setState({ workbookId, all: false, ids });
      return unknown;
    },
    [workbookId, total, indices, chosen, rowAt]
  );

  const clear = useCallback(() => setState(none(workbookId)), [workbookId]);
  return {
    indices,
    count: chosen.all ? total : chosen.ids.size,
    /** Every row the grid shows is ticked, including any not loaded. */
    all: chosen.all,
    ids: chosen.ids,
    change,
    clear,
  };
}
