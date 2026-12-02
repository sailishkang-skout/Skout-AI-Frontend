import { useApiFetch, useApiFetchBlob } from "./api-client";
import type { RowFilter, RowSort } from "./workbooks-v2-view";

/**
 * Exporting a workbook to CSV (WB2-078). The API chooses the rows, writes the file (guarding against spreadsheet
 * formulas), records the activity, and for more than 10,000 rows emails a link. The browser only says what is wanted
 * and saves what comes back.
 */
export type ExportScope = "all" | "filtered" | "selected";

export interface ExportRequest {
  scope: ExportScope;
  columnIds: string[];
  filters?: RowFilter[];
  sort?: RowSort[];
  search?: string;
  rowIds?: number[];
}

export interface WorkbookExport {
  id: string;
  status: "queued" | "processing" | "ready" | "failed" | "cancelled" | "expired";
  /** `email`: too large to download at once; a link is sent when it is ready. */
  delivery: "download" | "email";
  rows: number;
  rowsDone: number;
  /** Why it failed, in words. */
  error: string | null;
  /** Whether the link was emailed; null for a download. */
  emailed: boolean | null;
  createdAt: string;
}

export const MAX_EXPORT_SELECTION = 10_000;
export const isPreparing = (item: Pick<WorkbookExport, "status">) => item.status === "queued" || item.status === "processing";
/** Still changing: being prepared, or ready with its email not yet sent or given up on. */
export const isSettling = (item: Pick<WorkbookExport, "status" | "delivery" | "emailed">) => isPreparing(item) || (item.status === "ready" && item.delivery === "email" && item.emailed === null);

export const exportsKey = (workbookId: string) => ["workbooks-v2", workbookId, "exports"] as const;

export function useExportsApi() {
  const fetchApi = useApiFetch();
  const fetchBlob = useApiFetchBlob();
  const base = (workbookId: string) => `/api/v1/workbooks-v2/${workbookId}/exports`;
  return {
    create: (workbookId: string, request: ExportRequest, key: string) =>
      fetchApi<{ data: WorkbookExport }>(base(workbookId), { method: "POST", body: JSON.stringify(request), headers: { "Idempotency-Key": key } }).then((r) => r.data),
    get: (workbookId: string, exportId: string) => fetchApi<{ data: WorkbookExport }>(`${base(workbookId)}/${exportId}`).then((r) => r.data),
    list: (workbookId: string) => fetchApi<{ data: WorkbookExport[] }>(base(workbookId)).then((r) => r.data),
    cancel: (workbookId: string, exportId: string) => fetchApi<{ data: WorkbookExport }>(`${base(workbookId)}/${exportId}/cancel`, { method: "POST" }).then((r) => r.data),
    download: (workbookId: string, exportId: string) => fetchBlob(`${base(workbookId)}/${exportId}/download`),
  };
}

/** Hands a file to the browser to save. */
export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** The workbook's name without what a file name can't hold. */
export const exportFileName = (workbook: string) => `${workbook.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim() || "workbook"}.csv`;
