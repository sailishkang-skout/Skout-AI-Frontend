import { useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api-client";
import { useWorkbookRowsApi, type WorkbookChanges, type WorkbookRowWindow } from "@/lib/workbooks-v2-rows";
import { mergeRuns, runsKey, type WorkbookRun } from "@/lib/workbooks-v2-runs";
import { rowsKey } from "./use-row-window";

/** How long the API holds a request with nothing to say. */
const WAIT_SECONDS = 25;
/** The pause between answers, so busy runs arrive in batches and stay well inside the request limit. */
export const GAP_MS = 500;
export const RETRY_MS = { first: 1_000, longest: 30_000 };
/** Answers that asking again won't change: no access, no workbook, or an API without this route. */
const FINAL = [403, 404];

/**
 * Keeps the loaded rows up to date while runs change cells (WB2-055): asks the API for what changed since the rows
 * were read, waiting there until something has, and writes it into the loaded windows. `from` is the cursor of a rows
 * window; nothing happens until there is one.
 */
export function useLiveCells(workbookId: string, from: string | undefined) {
  const api = useWorkbookRowsApi();
  const client = useQueryClient();
  const latest = useRef({ api, from });
  latest.current = { api, from };
  const started = from !== undefined;

  useEffect(() => {
    if (!started) return;
    const stop = new AbortController();
    void follow(client, workbookId, latest.current.from!, (cursor) => latest.current.api.changes(workbookId, cursor, WAIT_SECONDS, stop.signal), stop.signal);
    return () => stop.abort();
  }, [client, workbookId, started]);
}

async function follow(client: QueryClient, workbookId: string, cursor: string, ask: (cursor: string) => Promise<{ data: WorkbookChanges }>, signal: AbortSignal) {
  let wait = RETRY_MS.first;
  while (!signal.aborted) {
    // A tab nobody is looking at asks for nothing, and catches up when it is looked at again.
    if (document.visibilityState === "hidden") {
      await until(signal, (done) => document.addEventListener("visibilitychange", done, { once: true, signal }));
      continue;
    }
    try {
      const { data } = await ask(cursor);
      if (signal.aborted) return;
      await apply(client, workbookId, data);
      cursor = data.cursor;
      wait = RETRY_MS.first;
      await pause(GAP_MS, signal);
    } catch (error) {
      if (signal.aborted || (error instanceof ApiError && FINAL.includes(error.status))) return;
      // The same cursor again: nothing that happened while disconnected is lost.
      await pause(wait, signal);
      wait = Math.min(wait * 2, RETRY_MS.longest);
    }
  }
}

async function apply(client: QueryClient, workbookId: string, changes: WorkbookChanges) {
  const queryKey = rowsKey(workbookId);
  // Runs' progress, for the runs panel and column headings.
  if (changes.runs?.length) client.setQueryData<WorkbookRun[]>(runsKey(workbookId), (held) => mergeRuns(held, changes.runs as WorkbookRun[]));
  if (changes.resync) return void client.invalidateQueries({ queryKey });
  if (!changes.cells.length) return;
  // A window on its way may have been read before these changes, so it must land before they are written over it.
  await Promise.allSettled(client.getQueryCache().findAll({ queryKey, fetchStatus: "fetching" }).map((query) => query.fetch()));
  const byRow = new Map<number, WorkbookChanges["cells"]>();
  for (const change of changes.cells) byRow.set(change.rowId, [...(byRow.get(change.rowId) ?? []), change]);
  client.setQueriesData<WorkbookRowWindow>({ queryKey }, (page) => {
    if (!page?.data.some((row) => byRow.has(row.id))) return page;
    return {
      ...page,
      data: page.data.map((row) => {
        const mine = byRow.get(row.id);
        if (!mine) return row;
        const cells = { ...row.cells };
        for (const { columnId, cell } of mine) {
          if (cell) cells[columnId] = cell;
          else delete cells[columnId];
        }
        return { ...row, cells };
      }),
    };
  });
}

/** Resolves when `begin` says so, or when the grid goes away. */
const until = (signal: AbortSignal, begin: (done: () => void) => void) =>
  new Promise<void>((resolve) => {
    signal.addEventListener("abort", () => resolve(), { once: true });
    begin(resolve);
  });
const pause = (ms: number, signal: AbortSignal) => until(signal, (done) => void setTimeout(done, ms));
