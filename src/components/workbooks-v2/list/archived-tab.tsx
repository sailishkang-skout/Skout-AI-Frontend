"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { LIST_PAGE_SIZE, when } from "@/lib/workbooks-v2";
import { useWorkbooksApi, workbookRunsQueryKey } from "@/lib/workbooks";
import { archiveKey, isConverting, useArchiveApi, type ArchivedSummary, type Conversion } from "@/lib/workbooks-v2-archive";
import { exportFileName, saveFile } from "@/lib/workbooks-v2-export";
import { useWorkbookColumnsApi, workbookColumnsQueryKey, workbookRunRowsQueryKey } from "@/lib/workbook-columns";
import type { WorkbookRun } from "@/types/api";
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

export const ARCHIVE_POLL_MS = 3_000;
type Opened = Pick<ArchivedSummary, "id" | "name" | "fields">;

/**
 * Workbooks made before Workbooks V2 (WB2-070, WB2-100, WB2-101): to look at, export, and convert to a new workbook.
 * Nothing here edits or runs them.
 */
export function ArchivedTab({ canEdit }: { canEdit: boolean }) {
  const api = useArchiveApi();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Opened | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const list = useQuery({
    ...authQueryOptions,
    queryKey: archiveKey(page),
    queryFn: () => api.list(page, LIST_PAGE_SIZE),
    enabled: authReady,
    placeholderData: keepPreviousData,
    staleTime: 0,
    // Follows conversions under way; they carry on if this page is closed.
    refetchInterval: (q) => (q.state.data?.data.some((w) => isConverting(w.conversion)) ? ARCHIVE_POLL_MS : false),
  });

  const act = async (workbook: ArchivedSummary, what: "convert" | "export") => {
    setBusy(`${what}:${workbook.id}`);
    setProblem(null);
    try {
      if (what === "convert") {
        await api.convert(workbook.id);
        await client.invalidateQueries({ queryKey: archiveKey(page) });
      } else saveFile(await api.export(workbook.id), exportFileName(`${workbook.name} (archive)`));
    } catch (error) {
      setProblem(explainError(error, what === "convert" ? `“${workbook.name}” could not be converted.` : `“${workbook.name}” could not be exported.`));
    } finally {
      setBusy(null);
    }
  };

  if (open) return <ArchivedWorkbook workbook={open} onBack={() => setOpen(null)} />;
  const items = list.data?.data;
  return (
    <div className="space-y-4">
      <Alert>
        These workbooks were made before the new Workbooks. They are read only: you can look at them, export their results, or convert one to a new workbook. Converting copies rows, columns and past results, uses no
        credits and leaves the old workbook as it is.
      </Alert>
      {list.isError ? (
        <Alert variant="error" onRetry={() => void list.refetch()}>
          {explainError(list.error, "Archived workbooks could not be loaded.")}
        </Alert>
      ) : null}
      {problem ? <Alert variant="error">{problem}</Alert> : null}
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
          {items.map((workbook) => (
            <li key={workbook.id} aria-label={workbook.name} className="space-y-2 px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block break-words font-medium">{workbook.name}</span>
                  <span className="text-muted-foreground">
                    {workbook.runs === 1 ? "1 run" : `${workbook.runs.toLocaleString("en-US")} runs`}
                    {workbook.lastRunAt ? ` · last run ${when(workbook.lastRunAt)}` : ""}
                  </span>
                </span>
                <span className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" aria-label={`Open ${workbook.name}, read only`} onClick={() => setOpen(workbook)}>
                    Open
                  </Button>
                  {canEdit ? (
                    <>
                      <Button type="button" size="sm" variant="outline" aria-label={`Export results of ${workbook.name}`} disabled={busy !== null} onClick={() => void act(workbook, "export")}>
                        {busy === `export:${workbook.id}` ? "Exporting…" : "Export results"}
                      </Button>
                      {!workbook.conversion || workbook.conversion.status === "failed" || (workbook.conversion.status === "completed" && !workbook.conversion.workbookId) ? (
                        <Button type="button" size="sm" disabled={busy !== null} onClick={() => void act(workbook, "convert")}>
                          {busy === `convert:${workbook.id}` ? "Starting…" : workbook.conversion?.status === "failed" ? "Try converting again" : "Convert to new workbook"}
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </span>
              </div>
              {workbook.conversion ? <ConversionState conversion={workbook.conversion} /> : null}
            </li>
          ))}
        </ul>
      )}
      {list.data ? <Pager page={page} pageSize={LIST_PAGE_SIZE} total={list.data.total} busy={list.isPlaceholderData} onPage={setPage} /> : null}
    </div>
  );
}

function ConversionState({ conversion }: { conversion: Conversion }) {
  const count = (value: number) => value.toLocaleString("en-US");
  if (isConverting(conversion)) {
    return (
      <p role="status" className="text-muted-foreground">
        {conversion.status === "queued" || !conversion.totalRows ? "Waiting to convert…" : `Converting: ${count(conversion.doneRows)} of ${count(conversion.totalRows)} rows.`} You can close this page.
      </p>
    );
  }
  if (conversion.status === "failed") return <Alert variant="error">{conversion.error ?? "The conversion failed."}</Alert>;
  if (!conversion.workbookId) return <p className="text-muted-foreground">The converted workbook was deleted. You can convert this one again.</p>;
  return (
    <div className="space-y-1">
      <p role="status">
        Converted.{" "}
        <Link className="font-medium underline" href={`/enrichment/workbooks-v2/${conversion.workbookId}`}>
          Open the new workbook
        </Link>
      </p>
      {conversion.excluded ? <p className="text-muted-foreground">{count(conversion.excluded)} people were left out because their data was erased.</p> : null}
      {conversion.notes.length ? (
        <details>
          <summary className="cursor-pointer text-muted-foreground">What changed in the conversion</summary>
          <ul className="list-disc pl-5 text-muted-foreground">
            {conversion.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function ArchivedWorkbook({ workbook, onBack }: { workbook: Opened; onBack: () => void }) {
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
        <p className="text-muted-foreground">Names, email and phone show each person’s current details. Export results for what each run found.</p>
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
