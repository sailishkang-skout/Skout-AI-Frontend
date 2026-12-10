import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { COLUMN_WIDTH, columnsKey, useWorkbooksV2Api, type ColumnPatch } from "@/lib/workbooks-v2";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { explainError } from "@/lib/workbooks-v2-errors";

/**
 * Resizing, renaming, freezing, moving, hiding and deleting a workbook's columns (WB2-071). All are saved on the
 * columns, which the whole workspace shares. A column being resized takes its new width at once; a refused change puts
 * it back.
 */
export function useColumnActions(workbookId: string, columns: WorkbookColumn[], onError: (message: string) => void) {
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  const [widths, setWidths] = useState<Record<string, number>>({});
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: columnsKey(workbookId) }), [client, workbookId]);

  const update = useCallback(
    async (columnId: string, patch: ColumnPatch) => {
      try {
        const answer = await api.updateColumn(workbookId, columnId, patch);
        client.setQueryData(columnsKey(workbookId), answer.columns);
        return true;
      } catch (error) {
        onError(explainError(error, "The column could not be changed."));
        void refresh();
        return false;
      }
    },
    [api, client, workbookId, onError, refresh]
  );

  const resizing = useCallback((columnId: string, width: number) => setWidths((w) => ({ ...w, [columnId]: Math.round(Math.min(COLUMN_WIDTH.max, Math.max(COLUMN_WIDTH.min, width))) })), []);
  const resized = useCallback(
    async (columnId: string, width: number) => {
      const next = Math.round(Math.min(COLUMN_WIDTH.max, Math.max(COLUMN_WIDTH.min, width)));
      resizing(columnId, next);
      await update(columnId, { width: next });
      setWidths((w) => Object.fromEntries(Object.entries(w).filter(([id]) => id !== columnId)));
    },
    [resizing, update]
  );

  /** Moves a column to where another one is. Ids, never positions, say which. */
  const move = useCallback(
    async (columnId: string, ontoId: string) => {
      const before = columns.map((c) => c.id);
      const from = before.indexOf(columnId);
      const to = before.indexOf(ontoId);
      if (from < 0 || to < 0 || from === to) return;
      const after = before.filter((id) => id !== columnId);
      after.splice(to, 0, columnId);
      client.setQueryData(columnsKey(workbookId), after.map((id) => columns.find((c) => c.id === id)!));
      try {
        // The order it was changed from, so that someone else's change in between is not written over.
        client.setQueryData(columnsKey(workbookId), (await api.reorderColumns(workbookId, after, before)).data);
      } catch (error) {
        onError(explainError(error, "The columns could not be moved."));
        void refresh();
      }
    },
    [columns, api, client, workbookId, onError, refresh]
  );

  /**
   * Deletes a column and its value in every row. The API refuses one another column uses, and takes it out of the
   * saved views that filtered or sorted by it, so the answer it returns is what the whole workspace now has.
   */
  const remove = useCallback(
    async (columnId: string) => {
      const answer = await api.deleteColumn(workbookId, columnId);
      client.setQueryData(columnsKey(workbookId), answer.columns);
    },
    [api, client, workbookId]
  );

  return { widths, resizing, resized, move, update, remove };
}
export type ColumnActions = ReturnType<typeof useColumnActions>;
