"use client";

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { importTitle, isRunning, useWorkbookImportApi } from "@/lib/workbooks-v2-import";

export const IMPORT_POLL_MS = 3_000;

/**
 * Imports run in the background whether or not their panel is open (WB2-073). This follows them for the whole workbook
 * page: it says what is still being added, and reads the rows and columns again when one ends.
 */
export function ImportActivity({ workbookId }: { workbookId: string }) {
  const api = useWorkbookImportApi();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const imports = useQuery({
    ...authQueryOptions,
    queryKey: ["workbooks-v2", workbookId, "imports"],
    queryFn: () => api.list(workbookId),
    enabled: authReady,
    refetchInterval: (query) => (query.state.data?.some((i) => isRunning(i.status)) ? IMPORT_POLL_MS : false),
  });
  const running = imports.data?.filter((i) => isRunning(i.status)) ?? [];
  const ids = imports.data ? running.map((i) => i.id).join(" ") : undefined;
  const before = useRef("");
  useEffect(() => {
    if (ids === undefined) return;
    const ended = before.current.split(" ").some((id) => id && !ids.split(" ").includes(id));
    before.current = ids;
    if (ended) for (const part of ["rows", "columns", "detail"]) void client.invalidateQueries({ queryKey: ["workbooks-v2", workbookId, part] });
  }, [ids, client, workbookId]);

  if (!running.length) return null;
  return (
    <ul role="status" aria-label="Rows being added" className="space-y-1 text-sm text-muted-foreground">
      {running.map((i) => (
        <li key={i.id}>
          Adding rows: {importTitle(i)} · {i.progress}%
        </li>
      ))}
    </ul>
  );
}
