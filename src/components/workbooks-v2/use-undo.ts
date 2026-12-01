import { useCallback, useRef, useSyncExternalStore } from "react";
import { MAX_WINDOW, useWorkbookRowsApi, type WorkbookRow } from "@/lib/workbooks-v2-rows";
import { UndoStack, planUndo, typed, type UndoStep } from "@/lib/workbooks-v2-undo";

/** One undo history per workbook open in this tab, and the requests that put a step back (WB2-071). */
export function useUndo(workbookId: string) {
  const api = useWorkbookRowsApi();
  const stacks = useRef(new Map<string, UndoStack>());
  let stack = stacks.current.get(workbookId);
  if (!stack) stacks.current.set(workbookId, (stack = new UndoStack()));
  const count = useSyncExternalStore(stack.subscribe, stack.count, stack.count);

  /** Rows as they are now, by id. */
  const read = useCallback(
    async (rowIds: number[]) => {
      const found = new Map<number, WorkbookRow>();
      for (let i = 0; i < rowIds.length; i += MAX_WINDOW) {
        for (const row of (await api.byIds(workbookId, rowIds.slice(i, i + MAX_WINDOW))).data) found.set(row.id, row);
      }
      return found;
    },
    [api, workbookId]
  );

  /** Puts one step back, leaving alone whatever changed since. */
  const apply = useCallback(
    async (step: UndoStep) => {
      const ids = Array.from(new Set([...step.cells.map((c) => c.rowId), ...step.rows.map((r) => r.rowId)]));
      const rows = await read(ids);
      const plan = planUndo(step, (rowId) => rows.get(rowId));
      for (const edit of plan.edits) await api.editRow(workbookId, edit.rowId, edit.cells);
      if (plan.remove.length) await api.deleteRows(workbookId, plan.remove);
      return plan;
    },
    [api, workbookId, read]
  );

  return { stack, count, read, apply };
}

/** What a row holds, as it would be typed, for telling later whether it is still as it was made. */
export const madeRow = (row: WorkbookRow) => ({ rowId: row.id, cells: Object.fromEntries(Object.keys(row.cells).map((columnId) => [columnId, typed(row, columnId)])) });
export type Undo = ReturnType<typeof useUndo>;
