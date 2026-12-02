import { useApiFetch, useApiFetchBlob } from "./api-client";
import type { Page } from "./workbooks-v2";

/**
 * Workbooks made before Workbooks V2 (WB2-100, WB2-101): listed, exported and converted through the API. The API does
 * the conversion in the background and charges nothing; the browser asks for it and follows it.
 */
export interface Conversion {
  status: "queued" | "processing" | "completed" | "failed";
  /** The new workbook, once it is ready and while it exists. */
  workbookId: string | null;
  totalRows: number;
  doneRows: number;
  error: string | null;
  /** What couldn't be carried over as it was. */
  notes: string[];
  /** People left out because their data was erased. */
  excluded: number;
}

export interface ArchivedSummary {
  id: string;
  name: string;
  fields: string[];
  runs: number;
  lastRunAt: string | null;
  createdAt: string;
  conversion: Conversion | null;
}

export const isConverting = (conversion: Conversion | null | undefined) => conversion?.status === "queued" || conversion?.status === "processing";

export const archiveKey = (page: number) => ["workbooks-v2", "archive", page] as const;

export function useArchiveApi() {
  const fetchApi = useApiFetch();
  const fetchBlob = useApiFetchBlob();
  const base = "/api/v1/workbooks-v2/archive";
  return {
    list: (page: number, pageSize: number) => fetchApi<Page<ArchivedSummary>>(`${base}?page=${page}&pageSize=${pageSize}`),
    convert: (id: string) => fetchApi<{ data: Conversion }>(`${base}/${id}/convert`, { method: "POST" }).then((r) => r.data),
    export: (id: string) => fetchBlob(`${base}/${id}/export`),
  };
}
