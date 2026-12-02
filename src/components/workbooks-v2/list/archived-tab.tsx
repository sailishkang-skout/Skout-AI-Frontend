"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { LIST_PAGE_SIZE, when } from "@/lib/workbooks-v2";
import { WORKBOOKS_QUERY_KEY, useWorkbooksApi, workbookRunsQueryKey } from "@/lib/workbooks";
import { useWorkbookColumnsApi, workbookColumnsQueryKey, workbookRunRowsQueryKey } from "@/lib/workbook-columns";
import type { EnrichmentWorkbook, WorkbookRun } from "@/types/api";
import { Pager } from "./pager";
import { explainError } from "@/lib/workbooks-v2-errors";

const FIELDS = [
  { key: "fullName", label: "Name" },
  { key: "title", label: "Title" },
  { key: "companyName", label: "Company" },
  { key: "companyDomain", label: "Domain" },
  { key: "email", label: "Email" },
  { key: "phone", label: "Phone" },
] as const;
const words = (value: string) => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/**
 * Workbooks made before Workbooks V2, to look at only (WB2-070). Nothing here edits or runs them, and there is no way
 * to convert one yet: the API for that does not exist.
 */
export function ArchivedTab() {
  const api = useWorkbooksApi();
  const authReady = useAuthReady();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<EnrichmentWorkbook | null>(null);
  const list = useQuery({ ...authQueryOptions, queryKey: WORKBOOKS_QUERY_KEY, queryFn: api.list, enabled: authReady });

  if (open) return <ArchivedWorkbook workbook={open} onBack={() => setOpen(null)} />;
  const items = list.data?.data;
  return (
    <div className="space-y-4">
      <Alert>These workbooks were made before Workbooks V2. You can look at them here; nothing is changed or run. Converting one to V2 isn’t available yet.</Alert>
      {list.isError ? (
        <Alert variant="error" onRetry={() => void list.refetch()}>
          {explainError(list.error, "Archived workbooks could not be loaded.")}
        </Alert>
      ) : null}
      {!items ? (
        list.isError ? null : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading archived workbooks…
          </p>
        )
      ) : !items.length ? (
        <p className="text-sm text-muted-foreground">There are no archived workbooks.</p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {items.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE).map((workbook) => (
            <li key={workbook.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block break-words font-medium">{workbook.name}</span>
                <span className="text-muted-foreground">
                  {words(workbook.status)} · last edited {when(workbook.updatedAt)}
                </span>
              </span>
              <Button type="button" size="sm" variant="outline" aria-label={`Open ${workbook.name}, read only`} onClick={() => setOpen(workbook)}>
                Open
              </Button>
            </li>
          ))}
        </ul>
      )}
      {items ? <Pager page={page} pageSize={LIST_PAGE_SIZE} total={items.length} busy={false} onPage={setPage} /> : null}
    </div>
  );
}

function ArchivedWorkbook({ workbook, onBack }: { workbook: EnrichmentWorkbook; onBack: () => void }) {
  const api = useWorkbooksApi();
  const authReady = useAuthReady();
  const runs = useQuery({ ...authQueryOptions, queryKey: workbookRunsQueryKey(workbook.id), queryFn: () => api.listRuns(workbook.id), enabled: authReady });
  const [chosen, setChosen] = useState<string | null>(null);
  const run = runs.data?.data.find((r) => r.id === chosen) ?? runs.data?.data[0];
  return (
    <section aria-label={`${workbook.name}, read only`} className="space-y-4 text-sm">
      <Button type="button" size="sm" variant="ghost" onClick={onBack}>
        <ArrowLeft aria-hidden />
        Back to archived workbooks
      </Button>
      <div>
        <h2 className="text-base font-semibold">{workbook.name}</h2>
        <p className="text-muted-foreground">Read only · looked up: {workbook.fields.map(words).join(", ")}</p>
      </div>
      {runs.isError ? (
        <Alert variant="error" onRetry={() => void runs.refetch()}>
          {explainError(runs.error, "This workbook’s past runs could not be loaded.")}
        </Alert>
      ) : !runs.data ? (
        <p role="status" className="text-muted-foreground">
          Loading past runs…
        </p>
      ) : !run ? (
        <p className="text-muted-foreground">This workbook was never run, so it holds no results.</p>
      ) : (
        <>
          <label className="block max-w-sm space-y-1">
            <span className="font-medium">Results of the run</span>
            <select className="h-10 w-full rounded-md border border-input bg-background px-3" value={run.id} onChange={(e) => setChosen(e.target.value)}>
              {runs.data.data.map((r) => (
                <option key={r.id} value={r.id}>
                  {when(r.queuedAt)} · {words(r.status)} · {r.totalRows.toLocaleString("en-US")} rows
                </option>
              ))}
            </select>
          </label>
          <ArchivedRows key={run.id} workbookId={workbook.id} run={run} />
        </>
      )}
    </section>
  );
}

function ArchivedRows({ workbookId, run }: { workbookId: string; run: WorkbookRun }) {
  const api = useWorkbookColumnsApi();
  const authReady = useAuthReady();
  const columns = useQuery({ ...authQueryOptions, queryKey: workbookColumnsQueryKey(workbookId), queryFn: () => api.list(workbookId), enabled: authReady });
  const rows = useQuery({ ...authQueryOptions, queryKey: workbookRunRowsQueryKey(workbookId, run.id), queryFn: () => api.getRunRows(workbookId, run.id), enabled: authReady });
  const [page, setPage] = useState(1);
  const error = rows.error ?? columns.error;
  if (error) {
    return (
      <Alert
        variant="error"
        onRetry={() => {
          void rows.refetch();
          void columns.refetch();
        }}
      >
        {explainError(error, "The results could not be loaded.")}
      </Alert>
    );
  }
  if (!rows.data || !columns.data) {
    return (
      <p role="status" className="text-muted-foreground">
        Loading results…
      </p>
    );
  }
  if (!rows.data.data.length) return <p className="text-muted-foreground">This run has no rows.</p>;
  const extra = columns.data.data;
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-xs">
          <thead className="bg-muted">
            <tr>
              {[...FIELDS.map((f) => f.label), ...extra.map((c) => c.label)].map((heading, i) => (
                <th key={`${i}-${heading}`} scope="col" className="whitespace-nowrap px-2 py-1.5 font-medium">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.data.data.slice((page - 1) * 100, page * 100).map((row) => (
              <tr key={row.prospectId} className="border-t">
                {FIELDS.map((f) => (
                  <td key={f.key} className="px-2 py-1">
                    {row[f.key] ?? ""}
                  </td>
                ))}
                {extra.map((c) => (
                  <td key={c.id} className="px-2 py-1">
                    {/* A failure's own message may name an outside service, so only that it failed is said. */}
                    {row.columns[c.key]?.status === "failed" ? "Failed" : (row.columns[c.key]?.value ?? "")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} pageSize={100} total={rows.data.data.length} busy={false} onPage={setPage} />
    </div>
  );
}
