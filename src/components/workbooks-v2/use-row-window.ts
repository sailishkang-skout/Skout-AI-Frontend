import { useCallback, useMemo } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { useWorkbookRowsApi, type WorkbookRow, type WorkbookRowWindow } from "@/lib/workbooks-v2-rows";
import { isArranged, isNarrowed, type RowsQuery } from "@/lib/workbooks-v2-view";

/** Rows are fetched in windows of this many, only around what is on screen (GRID-1). */
export const WINDOW_ROWS = 100;
const KEPT_MS = 30_000;
const STORED_ORDER: RowsQuery = { filters: [], sorts: [], search: "" };

export const rowsKey = (workbookId: string) => ["workbooks-v2", workbookId, "rows"] as const;

/** With a query, rows are windowed as filtered, searched and sorted, and `total` counts those it lets through. */
export function useRowWindow(workbookId: string, visible: { first: number; last: number }, query: RowsQuery = STORED_ORDER, ready = true) {
  const api = useWorkbookRowsApi();
  const client = useQueryClient();
  const authReady = useAuthReady();

  // The windows on screen, one beyond them, and the first, which says how many rows there are.
  const from = Math.max(0, Math.floor(visible.first / WINDOW_ROWS));
  const to = Math.floor(Math.max(visible.first, visible.last) / WINDOW_ROWS) + 1;
  const arranged = isArranged(query) ? JSON.stringify(query) : "";
  const keyOf = (page: number) => (arranged ? [...rowsKey(workbookId), "query", arranged, page] : [...rowsKey(workbookId), page]);
  const count = (answer: WorkbookRowWindow) => (isNarrowed(query) ? (answer.window.matched ?? answer.window.total) : answer.window.total);
  const first = client.getQueryData<WorkbookRowWindow>(keyOf(0));
  const known = first ? count(first) : undefined;
  const lastPage = known === undefined ? 0 : Math.floor(Math.max(0, known - 1) / WINDOW_ROWS);
  const pages = Array.from(new Set([0, ...Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((p) => p <= lastPage)]));

  const pageQuery = (page: number) => ({
    queryKey: keyOf(page),
    queryFn: () => (arranged ? api.query(workbookId, query, page * WINDOW_ROWS, WINDOW_ROWS) : api.window(workbookId, page * WINDOW_ROWS, WINDOW_ROWS)),
    staleTime: KEPT_MS,
  });
  const results = useQueries({ queries: pages.map((page) => ({ ...authQueryOptions, ...pageQuery(page), enabled: authReady && ready })) });

  const loaded = new Map<number, WorkbookRowWindow>();
  let total: number | undefined;
  /** Every row of the workbook, filtered or not. */
  let all: number | undefined;
  let newest = -1;
  results.forEach((result, i) => {
    if (!result.data) return;
    loaded.set(pages[i]!, result.data);
    // Windows answered at different moments may disagree; the latest answer counts.
    if (result.dataUpdatedAt > newest) {
      newest = result.dataUpdatedAt;
      total = count(result.data);
      all = result.data.window.total;
    }
  });
  const version = results.map((r) => r.dataUpdatedAt).join(",") + `|${pages.join(",")}`;
  const rowAt = useMemo(
    () => (index: number): WorkbookRow | undefined => loaded.get(Math.floor(index / WINDOW_ROWS))?.data[index % WINDOW_ROWS],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `loaded` changes exactly when `version` does
    [version, workbookId, arranged]
  );
  /** Where a row is among the loaded windows. */
  const indexOf = useCallback(
    (rowId: number): number | undefined => {
      for (const [page, answer] of Array.from(loaded)) {
        const at = answer.data.findIndex((r) => r.id === rowId);
        if (at >= 0) return page * WINDOW_ROWS + at;
      }
      return undefined;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
    [version, workbookId, arranged]
  );

  /** A row that may not be on screen. */
  const fetchRow = useCallback(
    async (index: number): Promise<WorkbookRow | undefined> => {
      const page = await client.fetchQuery(pageQuery(Math.floor(index / WINDOW_ROWS)));
      return page.data[index % WINDOW_ROWS];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, workbookId, arranged]
  );

  return {
    total,
    all,
    /** From the first window, for following changes (WB2-055). */
    cursor: loaded.get(0)?.cursor,
    /** Changes whenever the loaded rows do. */
    version,
    rowAt,
    indexOf,
    fetchRow,
    error: results.find((r) => r.isError)?.error ?? null,
    retry: () => results.forEach((r) => r.isError && void r.refetch()),
  };
}

/** Writes what the API answered straight into the loaded windows, so a saved cell does not blink while refetching. */
export function useRowCache() {
  const client = useQueryClient();
  return useMemo(
    () => ({
      replace(workbookId: string, row: WorkbookRow) {
        client.setQueriesData<WorkbookRowWindow>({ queryKey: rowsKey(workbookId) }, (page) =>
          page?.data.some((r) => r.id === row.id) ? { ...page, data: page.data.map((r) => (r.id === row.id ? row : r)) } : page
        );
      },
      /** A row added after all the others; `total` is how many there are now. */
      append(workbookId: string, row: WorkbookRow, total: number) {
        const index = total - 1;
        const page = Math.floor(index / WINDOW_ROWS);
        for (const [key, value] of client.getQueriesData<WorkbookRowWindow>({ queryKey: rowsKey(workbookId) })) {
          // Filtered and sorted windows have their own order and counts; they are asked for again below.
          if (!value || key.length !== rowsKey(workbookId).length + 1) continue;
          const fits = key[key.length - 1] === page && value.data.length === index % WINDOW_ROWS;
          client.setQueryData<WorkbookRowWindow>(key, { ...value, data: fits ? [...value.data, row] : value.data, window: { ...value.window, total } });
        }
        if (index % WINDOW_ROWS === 0) client.setQueryData<WorkbookRowWindow>([...rowsKey(workbookId), page], { data: [row], window: { total, hasMore: false } });
        void client.invalidateQueries({ queryKey: [...rowsKey(workbookId), "query"] });
      },
    }),
    [client]
  );
}
