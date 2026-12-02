import { useApiFetch } from "./api-client";
import type { DataType, WorkbookColumn } from "./workbooks-v2-import";
import type { RowsQuery } from "./workbooks-v2-view";

/** Reading and writing a Workbooks V2 workbook's rows. */
export interface WorkbookCell {
  /** An object where the column holds several named fields. */
  value: string | number | boolean | Record<string, string | number | boolean> | null;
  state: string;
  /** "cache": copied from what Skout already holds, for no credits. */
  foundVia: string | null;
  verification: string | null;
  /** From 0 to 1, where the source gives one. */
  confidence?: number | null;
  creditsCharged?: number;
  /** When the cell last changed. */
  updatedAt?: string;
  /** Why a cell was flagged or skipped, e.g. `suppressed`. */
  errorCode?: string | null;
  /** The same in words, where the API gives them. */
  reason?: string;
}

export interface WorkbookRow {
  id: number;
  prospectId: string | null;
  source: { type: string } & Record<string, unknown>;
  /** The row's person is on the suppression list or has opted out (WB2-027). */
  suppressed?: boolean;
  cells: Record<string, WorkbookCell>;
}

export interface WorkbookRowWindow {
  data: WorkbookRow[];
  /** `total`: every row of the workbook. `matched`: those a filter lets through. */
  window: { total: number; matched?: number; hasMore: boolean };
  /** Where following changes made after this window starts from. */
  cursor?: string;
}

/** What runs changed since a cursor (WB2-055). */
export interface WorkbookChanges {
  cursor: string;
  /** What changed is not all here: read the rows again. */
  resync: boolean;
  cells: Array<{ rowId: number; columnId: string; cell: WorkbookCell | null }>;
  runs: Array<{ id: string; columnId: string; status: string }>;
}

export interface PasteBody {
  columnIds: string[];
  values: string[][];
  /** The existing rows under the top of the block. Without it every row is new. */
  start?: { rowId: number; endRowId: number; rows: number };
}

export interface PasteResult {
  added: number;
  updated: number;
  cellsWritten: number;
  cellsCleared: number;
  rowCount: number;
  blankRows: number;
  invalid: { count: number };
  rejected: { count: number };
  skippedColumns: Array<{ columnId: string; values: number }>;
  /** The rows this paste made, so they can be undone. */
  addedRowIds?: number[];
}

/** The most rows one request may ask for. */
export const MAX_WINDOW = 500;

export function useWorkbookRowsApi() {
  const fetchApi = useApiFetch();
  const base = (workbookId: string) => `/api/v1/workbooks-v2/${workbookId}`;
  /** The same key on a retry, so the API never applies one change twice. */
  const keyed = (key: string, body: unknown) => ({ method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(body) });
  return {
    window: (workbookId: string, offset: number, limit: number) => fetchApi<WorkbookRowWindow>(`${base(workbookId)}/rows?offset=${offset}&limit=${limit}`),
    /** A window of the rows filtered, searched and sorted; the database does all of it, over every row. */
    query: (workbookId: string, { filters, sorts, search }: RowsQuery, offset: number, limit: number) =>
      fetchApi<WorkbookRowWindow>(`${base(workbookId)}/rows/query`, {
        method: "POST",
        body: JSON.stringify({ offset, limit, filters, sort: sorts, ...(search.trim() ? { search: search.trim() } : {}) }),
      }),
    /** These rows wherever they now are; ones that are gone are left out. At most `MAX_WINDOW`. */
    byIds: (workbookId: string, rowIds: number[]) =>
      fetchApi<WorkbookRowWindow>(`${base(workbookId)}/rows/query`, { method: "POST", body: JSON.stringify({ rowIds, limit: rowIds.length }) }),
    deleteRows: (workbookId: string, rowIds: number[]) => fetchApi<{ data: { deleted: number; rowCount: number } }>(`${base(workbookId)}/rows/delete`, { method: "POST", body: JSON.stringify({ rowIds }) }),
    /** Answers when there is news after `cursor`, or after `wait` seconds without any. */
    changes: (workbookId: string, cursor: string, wait: number, signal?: AbortSignal) =>
      fetchApi<{ data: WorkbookChanges }>(`${base(workbookId)}/changes?cursor=${encodeURIComponent(cursor)}&wait=${wait}`, { signal }),
    /** A row typed into the empty row. */
    addRow: (workbookId: string, cells: Record<string, string>, key: string) =>
      fetchApi<{ data: WorkbookRow; rowCount: number }>(`${base(workbookId)}/rows`, keyed(key, { cells })),
    editRow: (workbookId: string, rowId: number, cells: Record<string, string | null>) =>
      fetchApi<{ data: WorkbookRow }>(`${base(workbookId)}/rows/${rowId}`, { method: "PATCH", body: JSON.stringify({ cells }) }),
    paste: (workbookId: string, body: PasteBody, key: string) => fetchApi<{ data: PasteResult }>(`${base(workbookId)}/paste`, keyed(key, body)),
    addColumn: (workbookId: string, column: { name: string; dataType: DataType }, key: string) =>
      fetchApi<{ data: WorkbookColumn }>(`${base(workbookId)}/columns`, keyed(key, { name: column.name, type: "input", config: { dataType: column.dataType } })),
  };
}
