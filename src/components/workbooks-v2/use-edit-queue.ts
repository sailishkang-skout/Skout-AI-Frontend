import { useEffect, useRef, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, formatQueryError } from "@/lib/api-client";
import { EditQueue } from "@/lib/workbooks-v2-edit-queue";
import { useWorkbookRowsApi } from "@/lib/workbooks-v2-rows";
import { typed } from "@/lib/workbooks-v2-undo";
import type { Say } from "./grid-types";
import { rowsKey, useRowCache } from "./use-row-window";
import { madeRow, type Undo } from "./use-undo";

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

  // One queue per workbook, kept while another one is open so that its changes are still saved and reported.
  const queues = useRef(new Map<string, EditQueue>());
  let queue = queues.current.get(workbookId);
  if (!queue) queues.current.set(workbookId, (queue = new EditQueue()));
  const saving = useSyncExternalStore(queue.subscribe, queue.snapshot, queue.snapshot);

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
      if (change.kind === "task" && change.refused) return change.refused(error);
      say("error", formatQueryError(error, "That change could not be saved."));
      void client.invalidateQueries({ queryKey: rowsKey(workbookId) });
    },
  };

  // Leaving the page would lose changes still on their way, whichever workbook they belong to.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (Array.from(queues.current.values()).some((q) => q.snapshot().waiting.length)) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return { queue, saving };
}
