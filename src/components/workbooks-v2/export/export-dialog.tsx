"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ApiError, authQueryOptions, useAuthReady } from "@/lib/api-client";
import { MAX_EXPORT_SELECTION, exportFileName, exportsKey, isPreparing, isSettling, saveFile, useExportsApi, type ExportScope, type WorkbookExport } from "@/lib/workbooks-v2-export";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import type { RowsQuery } from "@/lib/workbooks-v2-view";
import { explainError } from "@/lib/workbooks-v2-errors";

const n = (value: number) => value.toLocaleString("en-US");
export const EXPORT_POLL_MS = 2_000;

const STATUS: Record<WorkbookExport["status"], string> = { queued: "Queued", processing: "Preparing", ready: "Ready", failed: "Failed", cancelled: "Cancelled", expired: "Expired" };

export interface ExportSelection {
  count: number;
  /** The ticked rows' ids; null when every row the grid shows is ticked. */
  rowIds: number[] | null;
}

/**
 * Export to CSV (WB2-078): all rows, the rows the filters and search show, or the ticked ones, with chosen columns.
 * The API writes the file; more than 10,000 rows are prepared in the background and emailed as a link.
 */
export function ExportDialog({
  workbook,
  columns,
  hidden,
  query,
  counts,
  selection,
  onClose,
}: {
  workbook: { id: string; name: string };
  columns: WorkbookColumn[];
  hidden: ReadonlySet<string>;
  query: RowsQuery;
  /** Rows the grid shows, and all of the workbook's. */
  counts: { shown: number | undefined; all: number | undefined };
  selection: ExportSelection;
  onClose: () => void;
}) {
  const api = useExportsApi();
  const client = useQueryClient();
  const narrowed = query.filters.length > 0 || query.search.trim() !== "";
  // Every shown row ticked, with a filter on, is the filtered rows.
  const everyShown = selection.count > 0 && selection.rowIds === null;
  const [scope, setScope] = useState<ExportScope>(selection.count && !everyShown ? "selected" : narrowed ? "filtered" : "all");
  const [chosen, setChosen] = useState<string[]>(() => columns.filter((c) => !hidden.has(c.id)).map((c) => c.id));
  // The order the file's columns are written in: the workbook's, until moved here.
  const [order, setOrder] = useState<string[]>(() => columns.map((c) => c.id));
  const ordered = order.flatMap((id) => columns.find((c) => c.id === id) ?? []);
  const move = (index: number, by: -1 | 1) =>
    setOrder(() => {
      const next = ordered.map((c) => c.id);
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });
  const [item, setItem] = useState<WorkbookExport | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** The last request failed in a way that asking again may fix. */
  const [retryable, setRetryable] = useState(false);
  const [attempt, setAttempt] = useState({ body: "", key: "" });

  const followed = useQuery({
    ...authQueryOptions,
    queryKey: [...exportsKey(workbook.id), item?.id],
    queryFn: () => api.get(workbook.id, item!.id),
    enabled: Boolean(item && isSettling(item)),
    refetchInterval: (q) => (q.state.data && !isSettling(q.state.data) ? false : EXPORT_POLL_MS),
    gcTime: 0,
  });
  const current = followed.data?.id === item?.id ? (followed.data ?? item) : item;

  // Large exports asked for earlier, so that closing this window doesn't lose them.
  const earlier = useQuery({ ...authQueryOptions, queryKey: [...exportsKey(workbook.id), "list"], queryFn: () => api.list(workbook.id), enabled: !item, gcTime: 0 });
  const background = (earlier.data ?? []).filter((e) => e.delivery === "email").slice(0, 5);

  const cancel = async (running: WorkbookExport) => {
    setBusy(true);
    setProblem(null);
    const key = [...exportsKey(workbook.id), running.id];
    try {
      await client.cancelQueries({ queryKey: key });
      const stopped = await api.cancel(workbook.id, running.id);
      client.setQueryData(key, stopped);
      setItem(stopped);
      // The same choices, asked again, are a new export.
      setAttempt({ body: "", key: "" });
    } catch (error) {
      setProblem(explainError(error, "The export could not be cancelled."));
      void client.invalidateQueries({ queryKey: key });
    } finally {
      setBusy(false);
    }
  };

  const download = async (ready: WorkbookExport) => {
    setBusy(true);
    setProblem(null);
    try {
      saveFile(await api.download(workbook.id, ready.id), exportFileName(workbook.name));
      setSaved(true);
    } catch (error) {
      setProblem(explainError(error, "The file could not be downloaded."));
      // A refusal may mean the export has changed since it was read: expired, or removed. Show it as it is now.
      const now = await api.get(workbook.id, ready.id).catch(() => null);
      if (now && now.status !== ready.status) {
        client.setQueryData([...exportsKey(workbook.id), ready.id], now);
        setItem(now);
        // What became of it is said above; the refusal would only repeat it, less well.
        setProblem(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const tooMany = scope === "selected" && selection.count > MAX_EXPORT_SELECTION;
  const startAgain = () => {
    setItem(null);
    setProblem(null);
    setRetryable(false);
    setSaved(false);
    setAttempt({ body: "", key: "" });
  };

  const send = async () => {
    if (busy || !chosen.length || tooMany) return;
    const request = {
      scope,
      // In the order listed, however they were ticked.
      columnIds: ordered.map((c) => c.id).filter((id) => chosen.includes(id)),
      ...(scope === "filtered" ? { filters: query.filters, search: query.search } : {}),
      ...(query.sorts.length ? { sort: query.sorts } : {}),
      ...(scope === "selected" ? { rowIds: selection.rowIds ?? [] } : {}),
    };
    const body = JSON.stringify(request);
    const key = attempt.body === body ? attempt.key : crypto.randomUUID();
    setAttempt({ body, key });
    setBusy(true);
    setProblem(null);
    setRetryable(false);
    try {
      const made = await api.create(workbook.id, request, key);
      setItem(made);
      setBusy(false);
      if (made.delivery === "download" && made.status === "ready") await download(made);
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) setAttempt({ body: "", key: "" });
      // A queue or server that failed, or no answer at all: the same request may well work shortly.
      setRetryable(!(error instanceof ApiError) || error.status >= 500 || error.status === 429);
      setProblem(explainError(error, "The export could not be started."));
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  const options: Array<{ value: ExportScope; label: string; disabled?: boolean }> = [
    { value: "all", label: `All rows${counts.all === undefined ? "" : ` (${n(counts.all)})`}` },
    { value: "filtered", label: narrowed ? `Filtered rows${counts.shown === undefined ? "" : ` (${n(counts.shown)})`}` : "Filtered rows (no filter or search is on)", disabled: !narrowed },
    {
      value: "selected",
      label: everyShown ? "Selected rows (every shown row is ticked: use the choice above)" : `Selected rows (${n(selection.count)})`,
      disabled: !selection.count || everyShown,
    },
  ];

  return (
    <Dialog open onClose={onClose} title="Export to CSV" className="max-w-lg">
      {current ? (
        <div className="space-y-4 text-sm">
          {/* A file removed after its link was emailed says why, and what to do, itself. */}
          {current.status === "failed" ? <Alert variant="error">{current.emailed ? (current.error ?? "The export failed. Export again.") : `${current.error ?? "The export failed."} Nothing was sent. Try again.`}</Alert> : null}
          {current.status === "expired" ? <Alert variant="warning">This file has expired. Export again.</Alert> : null}
          {current.status === "cancelled" ? <p role="status">Export cancelled. Nothing was sent.</p> : null}
          {current.status === "failed" || current.status === "expired" ? (
            <Button type="button" onClick={startAgain}>
              Export again
            </Button>
          ) : null}
          {isPreparing(current) ? (
            <div className="space-y-2">
              <p role="status">
                {current.status === "queued" ? `Queued: ${n(current.rows)} rows are waiting to be prepared.` : `Preparing ${n(current.rows)} rows… ${n(current.rowsDone)} done.`}
              </p>
              <div role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={current.rows} aria-valuenow={current.rowsDone} className="h-2 overflow-hidden rounded bg-muted">
                <div className="h-full bg-primary" style={{ width: `${current.rows ? (current.rowsDone / current.rows) * 100 : 0}%` }} />
              </div>
              <p className="text-muted-foreground">A link will be emailed to you when it is ready. You can close this page.</p>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void cancel(current)}>
                Cancel export
              </Button>
            </div>
          ) : null}
          {current.status === "ready" ? (
            <div className="space-y-2">
              <p role="status">
                {current.delivery === "email"
                  ? current.emailed === null
                    ? `${n(current.rows)} rows are ready. Emailing you the link…`
                    : current.emailed
                    ? `${n(current.rows)} rows are ready. The download link has been emailed to you.`
                    : `${n(current.rows)} rows are ready. The email could not be sent, so download the file here.`
                  : saved
                    ? `Exported ${n(current.rows)} rows. The file has been saved.`
                    : `${n(current.rows)} rows are ready.`}
              </p>
              <Button type="button" disabled={busy} onClick={() => void download(current)}>
                {busy ? "Downloading…" : saved ? "Download again" : "Download"}
              </Button>
            </div>
          ) : null}
          {followed.isError ? <Alert variant="warning">Progress could not be read. Trying again.</Alert> : null}
          {problem ? <Alert variant="error">{problem}</Alert> : null}
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      ) : (
        <form className="space-y-4 text-sm" onSubmit={submit}>
          <fieldset className="space-y-1">
            <legend className="font-medium">Which rows</legend>
            {options.map((option) => (
              <label key={option.value} className="flex items-center gap-2 aria-disabled:opacity-60" aria-disabled={option.disabled}>
                <input type="radio" name="scope" checked={scope === option.value} disabled={option.disabled} onChange={() => setScope(option.value)} />
                {option.label}
              </label>
            ))}
          </fieldset>
          <fieldset className="space-y-1">
            <legend className="font-medium">Columns</legend>
            <p className="text-muted-foreground">The file has the ticked columns, in this order.</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setChosen(columns.map((c) => c.id))}>
                Select all
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setChosen([])}>
                Clear
              </Button>
            </div>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
              {ordered.map((c, index) => (
                <div key={c.id} className="flex items-center gap-1">
                  <label className="flex min-w-0 flex-1 items-center gap-2">
                    <input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => setChosen((list) => (e.target.checked ? [...list, c.id] : list.filter((id) => id !== c.id)))} />
                    <span className="truncate">{c.name}</span>
                  </label>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Move ${c.name} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp aria-hidden className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Move ${c.name} down`} disabled={index === ordered.length - 1} onClick={() => move(index, 1)}>
                    <ArrowDown aria-hidden className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </fieldset>
          <p className="text-muted-foreground">More than 10,000 rows are emailed to you as a link. Values that a spreadsheet would run as a formula are written as text, with ’ in front.</p>
          {tooMany ? <Alert variant="warning">Export at most {n(MAX_EXPORT_SELECTION)} ticked rows. Use a filter, or export all rows.</Alert> : null}
          {problem ? (
            <Alert variant="error" onRetry={retryable && !busy ? () => void send() : undefined}>
              {problem}
            </Alert>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !chosen.length || tooMany}>
              {busy ? "Exporting…" : "Export"}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
          {background.length ? (
            <section aria-label="Your recent large exports" className="space-y-1 border-t pt-3">
              <h3 className="font-medium">Your recent large exports</h3>
              <ul className="space-y-1">
                {background.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2">
                    <span>
                      {new Date(e.createdAt).toLocaleString()} · {n(e.rows)} rows · {STATUS[e.status]}
                    </span>
                    <Button type="button" size="sm" variant="outline" onClick={() => (setProblem(null), setSaved(false), setItem(e))}>
                      View
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </form>
      )}
    </Dialog>
  );
}

/** The page an emailed link opens: the one export it names, to download. */
export function LinkedExport({ workbook, exportId, onClose }: { workbook: { id: string; name: string }; exportId: string; onClose: () => void }) {
  const api = useExportsApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const authReady = useAuthReady();
  const item = useQuery({
    queryKey: [...exportsKey(workbook.id), exportId],
    queryFn: () => api.get(workbook.id, exportId),
    // Opened straight from an email, before the session may be ready.
    enabled: authReady,
    refetchInterval: (q) => (q.state.data && isPreparing(q.state.data) ? EXPORT_POLL_MS : false),
    retry: false,
  });
  const download = async () => {
    setBusy(true);
    setProblem(null);
    try {
      saveFile(await api.download(workbook.id, exportId), exportFileName(workbook.name));
    } catch (error) {
      setProblem(explainError(error, "The file could not be downloaded."));
      // It may have expired or been removed since this page read it, and then the page says so itself.
      const now = await item.refetch();
      if (now.data && now.data.status !== "ready") setProblem(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Your export" className="space-y-2 rounded-lg border bg-background p-4 text-sm">
      {item.isError ? (
        <Alert variant="error">
          {/* Another person's export is answered as not found; reloading would not help. */}
          {item.error instanceof ApiError && item.error.status === 404 ? "This export can’t be opened." : explainError(item.error, "This export can’t be opened.")} Only the person who asked for it can download it: ask them for
          the file, or export the workbook yourself.
        </Alert>
      ) : !item.data ? (
        <p role="status">Finding your export…</p>
      ) : item.data.status === "ready" ? (
        <>
          <p>Your export of {n(item.data.rows)} rows is ready.</p>
          <Button type="button" disabled={busy} onClick={() => void download()}>
            {busy ? "Downloading…" : "Download CSV"}
          </Button>
        </>
      ) : isPreparing(item.data) ? (
        <p role="status">
          {item.data.status === "queued" ? `Your export of ${n(item.data.rows)} rows is queued.` : `Preparing your export: ${n(item.data.rowsDone)} of ${n(item.data.rows)} rows.`}
        </p>
      ) : (
        <Alert variant="warning">
          {item.data.status === "expired" ? "This file has expired. Export again." : item.data.status === "cancelled" ? "This export was cancelled. Export again." : (item.data.error ?? "The export failed. Try again.")}
        </Alert>
      )}
      {problem ? <Alert variant="error">{problem}</Alert> : null}
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>
        Dismiss
      </Button>
    </section>
  );
}
