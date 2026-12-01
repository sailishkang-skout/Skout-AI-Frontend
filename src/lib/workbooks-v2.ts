import { useApiFetch } from "./api-client";
import type { WorkbookColumn } from "./workbooks-v2-import";

/** Workbooks V2 themselves: listing, opening and managing them (WB2-070), and managing their columns (WB2-071, WB2-074). */
export interface WorkbookSummary {
  id: string;
  name: string;
  rowCount: number;
  rowLimit: number;
  columnCount: number;
  lastRun: { id: string; columnId: string; status: string; createdAt: string; startedAt: string | null; finishedAt: string | null } | null;
  createdBy: { id: string; name: string | null; email: string } | null;
  createdAt: string;
  updatedAt: string;
}
export type DeletedWorkbook = WorkbookSummary & { deletedAt: string; restorableUntil: string };

export interface ColumnDetail extends WorkbookColumn {
  operation: string | null;
  position: number;
  width: number;
  hidden: boolean;
  frozen: boolean;
}
export type WorkbookDetail = WorkbookSummary & { columns: ColumnDetail[] };

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NewColumn {
  name: string;
  type: "input" | "enrichment" | "ai" | "formula" | "action";
  operation?: string;
  config: Record<string, unknown>;
}

export type ColumnPatch = Partial<{ name: string; width: number; hidden: boolean; frozen: boolean; config: Record<string, unknown> }>;

export const LIST_PAGE_SIZE = 25;
export const COLUMN_WIDTH = { min: 60, max: 1_000 } as const;
export const MAX_WORKBOOK_NAME = 200;

export const workbooksKey = ["workbooks-v2"] as const;
export const listKey = (page: number) => ["workbooks-v2", "list", page] as const;
export const deletedKey = (page: number) => ["workbooks-v2", "deleted", page] as const;
export const detailKey = (workbookId: string) => ["workbooks-v2", workbookId, "detail"] as const;
export const columnsKey = (workbookId: string) => ["workbooks-v2", workbookId, "columns"] as const;

export function useWorkbooksV2Api() {
  const fetchApi = useApiFetch();
  const root = "/api/v1/workbooks-v2";
  const of = (id: string) => `${root}/${id}`;
  const send = (method: string, body?: unknown, key?: string) => ({
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    // The same key on a retry, so nothing is made twice.
    ...(key ? { headers: { "Idempotency-Key": key } } : {}),
  });
  return {
    list: (page: number) => fetchApi<Page<WorkbookSummary>>(`${root}?page=${page}&pageSize=${LIST_PAGE_SIZE}`),
    deleted: (page: number) => fetchApi<Page<DeletedWorkbook>>(`${root}/deleted?page=${page}&pageSize=${LIST_PAGE_SIZE}`),
    get: (id: string) => fetchApi<{ data: WorkbookDetail }>(of(id)).then((r) => r.data),
    create: (name: string, key: string) => fetchApi<{ data: WorkbookDetail }>(root, send("POST", { name }, key)).then((r) => r.data),
    rename: (id: string, name: string) => fetchApi<{ data: WorkbookDetail }>(of(id), send("PATCH", { name })).then((r) => r.data),
    duplicate: (id: string, includeRows: boolean, key: string) => fetchApi<{ data: WorkbookDetail }>(`${of(id)}/duplicate`, send("POST", { includeRows }, key)).then((r) => r.data),
    remove: (id: string) => fetchApi<{ data: { id: string; restorableUntil: string } }>(of(id), send("DELETE")).then((r) => r.data),
    restore: (id: string) => fetchApi<{ data: WorkbookDetail }>(`${of(id)}/restore`, send("POST", {})).then((r) => r.data),
    addColumn: (id: string, column: NewColumn, key: string) => fetchApi<{ data: ColumnDetail; columns: ColumnDetail[] }>(`${of(id)}/columns`, send("POST", column, key)),
    updateColumn: (id: string, columnId: string, patch: ColumnPatch) => fetchApi<{ data: ColumnDetail; columns: ColumnDetail[] }>(`${of(id)}/columns/${columnId}`, send("PATCH", patch)),
    deleteColumn: (id: string, columnId: string) => fetchApi<{ columns: ColumnDetail[] }>(`${of(id)}/columns/${columnId}`, send("DELETE")),
    reorderColumns: (id: string, columnIds: string[], previousColumnIds: string[]) =>
      fetchApi<{ data: ColumnDetail[] }>(`${of(id)}/columns/reorder`, send("POST", { columnIds, previousColumnIds })),
  };
}

export const personName = (person: WorkbookSummary["createdBy"]) => person?.name || person?.email || "Someone who has left";

const RUN_STATUS: Record<string, string> = { queued: "Queued", running: "Running", paused: "Paused", completed: "Completed", cancelled: "Cancelled", failed: "Failed" };

export function when(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export const lastRunText = (run: WorkbookSummary["lastRun"]) => (run ? `${RUN_STATUS[run.status] ?? "Run"} · ${when(run.finishedAt ?? run.createdAt)}` : "Never run");
