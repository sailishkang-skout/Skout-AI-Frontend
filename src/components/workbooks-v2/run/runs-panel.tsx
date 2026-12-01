"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatQueryError } from "@/lib/api-client";
import { when } from "@/lib/workbooks-v2";
import { RUN_STATUS, isRunPermission, percent, processed, type WorkbookRun } from "@/lib/workbooks-v2-runs";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import type { Runs } from "./use-runs";

const n = (value: number) => value.toLocaleString("en-US");

/** The workbook's runs, newest first, with pause, resume and cancel for those who may run columns (WB2-076). */
export function RunsPanel({ runs, columns, canRun, highlight, onClose }: { runs: Runs; columns: WorkbookColumn[]; canRun: boolean; highlight?: string | null; onClose: () => void }) {
  const [cancelling, setCancelling] = useState<WorkbookRun | null>(null);
  const name = (columnId: string) => columns.find((c) => c.id === columnId)?.name ?? "A removed column";

  return (
    <section aria-labelledby="runs-heading" className="space-y-3 rounded-lg border bg-background p-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 id="runs-heading" className="text-base font-semibold">
          Runs
        </h2>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          <X aria-hidden />
          Close runs
        </Button>
      </div>
      <p className="text-muted-foreground">Runs carry on in the background. You can close this page.</p>
      {runs.error ? (
        <Alert variant="warning" onRetry={runs.retry}>
          {runs.runs ? "Progress may be out of date. " : ""}
          {formatQueryError(runs.error, "Runs could not be loaded.")}
        </Alert>
      ) : null}
      {!runs.runs ? (
        runs.error ? null : (
          <p role="status">Loading runs…</p>
        )
      ) : !runs.runs.length ? (
        <p>Nothing has been run in this workbook yet.</p>
      ) : (
        <ul className="max-h-96 divide-y overflow-y-auto">
          {runs.runs.map((run) => {
            const busy = runs.controlling === run.id;
            const label = `${name(run.columnId)} run`;
            return (
              <li key={run.id} aria-label={label} className={`space-y-1 py-3 ${highlight === run.id ? "bg-accent px-2" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{name(run.columnId)}</span>
                  <Badge tone={statusTone(run.status)}>{RUN_STATUS[run.status] ?? run.status}</Badge>
                  <span className="text-muted-foreground">Started {when(run.startedAt ?? run.createdAt)}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label={`${label} progress`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent(run)}
                  className="h-2 overflow-hidden rounded bg-muted"
                >
                  <div className="h-full bg-primary" style={{ width: `${percent(run)}%` }} />
                </div>
                <p className="text-muted-foreground">
                  {n(processed(run))} of {n(run.rows)} rows processed · {n(run.counts.found)} found · {n(run.counts.notFound)} not found · {n(run.counts.skipped)} skipped · {n(run.counts.error)} errors
                  {run.counts.cancelled ? ` · ${n(run.counts.cancelled)} not run` : ""}
                </p>
                <p className="text-muted-foreground">
                  {n(run.creditsUsed)} of at most {n(run.maxCredits)} Data Credits used
                  {run.aiActionsUsed ? ` · ${n(run.aiActionsUsed)} AI actions used` : ""}
                </p>
                {run.status === "paused" && run.pauseReason ? <Alert variant="warning">Paused: {run.pauseReason}</Alert> : null}
                {canRun && (run.status === "queued" || run.status === "running" || run.status === "paused") ? (
                  <div className="flex gap-2">
                    {run.status === "paused" ? (
                      <Button type="button" size="sm" disabled={busy} onClick={() => runs.control(run.id, "resume")}>
                        Resume
                      </Button>
                    ) : (
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => runs.control(run.id, "pause")}>
                        Pause
                      </Button>
                    )}
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setCancelling(run)}>
                      Cancel run
                    </Button>
                  </div>
                ) : null}
                {runs.failed?.runId === run.id ? (
                  <Alert variant="error">
                    {isRunPermission(runs.failed.error) ? "You no longer have access to run columns." : formatQueryError(runs.failed.error, "The run could not be changed.")}
                  </Alert>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={Boolean(cancelling)} onClose={() => setCancelling(null)} title="Cancel this run?">
        <div className="space-y-4 text-sm">
          <p>Finished results are kept and stay charged. Rows not yet run are left as they are, and unused credits are released.</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                runs.control(cancelling!.id, "cancel");
                setCancelling(null);
              }}
            >
              Cancel the run
            </Button>
            <Button type="button" variant="ghost" onClick={() => setCancelling(null)}>
              Keep it running
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
