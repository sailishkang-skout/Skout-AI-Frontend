import { useEffect, useRef, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api-client";
import { EditQueue } from "@/lib/workbooks-v2-edit-queue";
import { useWorkbookRowsApi } from "@/lib/workbooks-v2-rows";
import { typed } from "@/lib/workbooks-v2-undo";
import type { Say } from "./grid-types";
import { missedChange, queuesOf, takeMissed } from "./unsaved-changes";
import { rowsKey, useRowCache } from "./use-row-window";
import { madeRow, type Undo } from "./use-undo";
import { explainError } from "@/lib/workbooks-v2-errors";

/** Sending the same request again can only help when the failure was not the API's answer to it. */
function retryable(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.status >= 500 || error.status === 429 || (error.body as { retryable?: unknown } | undefined)?.retryable === true;
}

/** Changes on their way to the API, saved in order; what each typed row and edit did is kept for undoing. */
export function useEditQueue(workbookId: string, undo: Undo, say: Say, refreshList: () => void) {
  const api = useWorkbookRowsApi();
  const client = useQueryClient();
  const cache = useRowCache();

  // One queue per workbook, kept while the person is elsewhere so that its changes are still saved and reported.
  const queues = queuesOf(client);
  let queue = queues.get(workbookId);
  if (!queue) queues.set(workbookId, (queue = new EditQueue()));
  const saving = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);

  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => void (shown.current = false);
  }, []);
  // Refused while nobody was looking: said now.
  useEffect(() => {
    const missed = takeMissed(client, workbookId);
    if (missed) say("error", missed);
  }, [client, workbookId, say]);

  queue.handlers = {
    add: async (change) => {
      const { data, rowCount } = await api.addRow(workbookId, change.cells, change.key);
      cache.append(workbookId, data, rowCount);
      undo.stack.push({ label: "adding a row", cells: [], rows: [madeRow(data)] });
      refreshList();
      return { id: data.id };
    },
    edit: async (rowId, cells, before) => {
      const { data } = await api.editRow(workbookId, rowId, cells);
      cache.replace(workbookId, data);
      if (before) undo.stack.push({ label: "an edit", rows: [], cells: Object.keys(cells).map((columnId) => ({ rowId, columnId, before: before[columnId] ?? null, after: typed(data, columnId) })) });
    },
    retryable,
    refused: (change, error) => {
      if (!shown.current) missedChange(client, workbookId, explainError(error, "A change you made before leaving this workbook was not saved."));
      if (change.kind === "task" && change.refused) return change.refused(error);
      say("error", explainError(error, "That change could not be saved."));
      void client.invalidateQueries({ queryKey: rowsKey(workbookId) });
    },
  };

  return { queue, saving };
}
