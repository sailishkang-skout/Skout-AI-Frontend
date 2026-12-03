"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { SCOPES, errorCode, lacksConfirmationToken, previewFrom, useRunsApi, willRun, type RunPreview, type RunScope, type WorkbookRun } from "@/lib/workbooks-v2-runs";
import { explainError, needsMessage } from "@/lib/workbooks-v2-errors";

const n = (value: number) => value.toLocaleString("en-US");
const AGAIN = "Check the new numbers and confirm again.";
const CHANGED = `Something changed since this preview, so nothing was started. ${AGAIN}`;
/** Refusals that mean: look at the numbers again. What is said for each. */
const STALE: Record<string, string> = {
  PREVIEW_STALE: CHANGED,
  CONFIRMATION_STALE: CHANGED,
  OVERWRITE_CONFIRMATION_REQUIRED: CHANGED,
  CONFIRMATION_REQUIRED: `This run has to be confirmed, so nothing was started. ${AGAIN}`,
  CONFIRMATION_EXPIRED: `That confirmation had expired, or a newer preview replaced it, so nothing was started. ${AGAIN}`,
  CONFIRMATION_INVALID: `That confirmation wasn’t accepted, so nothing was started. ${AGAIN}`,
  CONFIRMATION_USED: "That confirmation had already started a run, so nothing new was started. Open Runs to see it before running again.",
};

export interface RunChoice {
  columnId: string;
  scope: RunScope;
  /** The rows meant by "Selected rows"; null when there are none to offer. */
  rowIds: number[] | null;
}

/**
 * Before every run (WB2-076): what the API says will run, be skipped and cost, and the person's confirmation. Starting
 * sends back the preview's token, so what starts is what was shown.
 */
export function RunDialog({
  workbookId,
  column,
  initial,
  onStarted,
  onClose,
}: {
  workbookId: string;
  column: WorkbookColumn;
  initial: RunChoice;
  onStarted: (run: WorkbookRun) => void;
  onClose: () => void;
}) {
  const api = useRunsApi();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const [scope, setScope] = useState<RunScope>(initial.scope);
  const rowIds = scope === "selected" ? (initial.rowIds ?? undefined) : undefined;
  const choice = { columnId: column.id, scope, ...(rowIds ? { rowIds } : {}) };
  // The settings are part of the key, so changing them asks again.
  const key = ["workbooks-v2", workbookId, "preview", column.id, scope, rowIds?.join(",") ?? "", JSON.stringify(column.config)];
  const preview = useQuery({ ...authQueryOptions, queryKey: key, queryFn: () => api.preview(workbookId, choice), enabled: authReady, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });
  const [overwrite, setOverwrite] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const reset = () => {
    setOverwrite(false);
    setConfirmed(false);
  };
  const again = () => {
    setProblem(null);
    reset();
    void preview.refetch();
  };

  const data = preview.data;
  // A tick belongs to the preview it was given for: if another arrives, for whatever reason, it has to be given again.
  const shown = data ? `${data.previewToken}:${data.confirmation?.token ?? ""}` : "";
  const [tickedFor, setTickedFor] = useState(shown);
  if (tickedFor !== shown) {
    setTickedFor(shown);
    reset();
  }
  const start = async (allowPartial: boolean) => {
    if (!data || starting) return;
    setStarting(true);
    setProblem(null);
    try {
      const run = await api.start(workbookId, {
        ...choice,
        previewToken: data.previewToken,
        ...(data.requiresConfirmation ? { confirmOverwrite: overwrite } : {}),
        ...(data.confirmation?.required ? { confirmationToken: data.confirmation.token } : {}),
        ...(allowPartial ? { allowPartial: true } : {}),
      });
      onStarted(run);
    } catch (error) {
      const code = errorCode(error);
      if (code && Object.hasOwn(STALE, code)) {
        // Nothing started. What changed has to be seen and confirmed afresh.
        reset();
        const next = previewFrom(error);
        // The old token is never sent again. A preview that came with the refusal has no token of its own, so when one
        // is needed the preview is asked for afresh.
        if (next && !lacksConfirmationToken(next)) client.setQueryData(key, next);
        else void preview.refetch();
        setProblem(STALE[code]!);
      } else {
        setProblem(explainError(error, "The run could not be started."));
      }
      setStarting(false);
    }
  };

  const short = data ? column.type === "enrichment" && data.dataCredits.max > data.dataCredits.available : false;
  const unconfirmed = data ? (data.requiresConfirmation && !overwrite) || (Boolean(data.confirmation?.required) && (!confirmed || lacksConfirmationToken(data))) : true;
  const nothing = data ? willRun(data) === 0 : true;
  const noAllowance = data && column.type === "ai" && data.aiActions.expected > 0 && data.aiActions.available === 0;

  return (
    <Dialog open onClose={onClose} title={`Run “${column.name}”`} className="max-w-lg">
      <div className="space-y-4 text-sm">
        <label className="block space-y-1">
          <span className="font-medium">Which rows</span>
          <Select
            value={scope}
            disabled={starting}
            onChange={(e) => {
              setProblem(null);
              reset();
              setScope(e.target.value as RunScope);
            }}
          >
            {SCOPES.filter((s) => s.value !== "selected" || initial.rowIds).map((s) => (
              <option key={s.value} value={s.value}>
                {s.value === "selected" ? `${s.label} (${n(initial.rowIds!.length)})` : s.label}
              </option>
            ))}
          </Select>
        </label>
        {preview.isError ? (
          <Alert variant="error" onRetry={again}>
            {explainError(preview.error, "The cost preview could not be worked out.")}
          </Alert>
        ) : !data || preview.isFetching ? (
          <p role="status">Working out what this run would do…</p>
        ) : (
          <>
            <Numbers preview={data} column={column} />
            {!data.sourcesAvailable ? <Alert variant="warning">No data source is available for this column. Check its sources in column settings.</Alert> : null}
            {noAllowance ? <Alert variant="warning">This month’s AI actions are used up. Wait until next month, or ask a workspace owner to change the plan in Settings → Workspace.</Alert> : null}
            {nothing ? <Alert variant="warning">No row can run with this choice. Choose other rows, or check the reasons above.</Alert> : null}
            {data.requiresConfirmation ? (
              <label className="flex items-start gap-2 rounded-md border p-3">
                <input type="checkbox" className="mt-1" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                <span>
                  {n(data.rows.rerun)} cell{data.rows.rerun === 1 ? " already has" : "s already have"} a value. Run {data.rows.rerun === 1 ? "it" : "them"} again: a value is replaced, and charged, only if a different one is found.
                </span>
              </label>
            ) : null}
            {column.operation === "send_to_webhook" && data.actionTarget ? (
              <p className="rounded-md border p-3">
                Rows are sent to <span className="break-all font-mono font-medium">{data.actionTarget}</span>
              </p>
            ) : null}
            {data.confirmation?.required ? (
              <label className="flex items-start gap-2 rounded-md border p-3">
                <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                <span className="font-medium">{data.confirmation.summary}</span>
              </label>
            ) : data.confirmation ? (
              <p className="font-medium">{data.confirmation.summary}</p>
            ) : null}
          </>
        )}
        {problem ? <Alert variant="warning">{problem}</Alert> : null}
        {data && short && !nothing ? (
          <div className="space-y-2 rounded-md border border-warning/60 p-3">
            <p role="alert">
              Your balance of {n(data.dataCredits.available)} Data Credits doesn’t cover the most this run could cost ({n(data.dataCredits.max)}). Nothing starts unless you choose.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" disabled={starting || unconfirmed || preview.isFetching || (data.dataCredits.available === 0 && data.rows.fromCache === 0)} onClick={() => void start(true)}>
                {starting ? "Starting…" : "Run as many rows as the balance covers"}
              </Button>
              <Link href="/settings/workspace" className="font-medium text-primary underline underline-offset-4">
                Buy credits
              </Link>
            </div>
            <p className="text-muted-foreground">Rows run in order until the balance no longer covers the next one. The run then pauses, and you can resume it after buying credits.</p>
          </div>
        ) : null}
        <div className="flex gap-2">
          {short ? null : (
            <Button type="button" disabled={starting || nothing || unconfirmed || preview.isFetching || !data?.sourcesAvailable || Boolean(noAllowance)} onClick={() => void start(false)}>
              {starting ? "Starting…" : "Start run"}
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Numbers({ preview, column }: { preview: RunPreview; column: WorkbookColumn }) {
  const { rows, dataCredits, aiActions } = preview;
  const line = (label: string, value: number | string, show = true) =>
    show ? (
      <div key={label} className="flex justify-between gap-4 py-0.5">
        <dt>{label}</dt>
        <dd className="font-medium tabular-nums">{typeof value === "number" ? n(value) : value}</dd>
      </div>
    ) : null;
  // For an action, the confirmation's list names the missing inputs again: each reason is shown once, with its count.
  const confirmed = preview.confirmation?.skipped ?? [];
  const reasons = [...preview.missingInputs.filter((r) => !confirmed.some((c) => c.reason === r.reason)), ...confirmed];
  return (
    <div className="space-y-3">
      <dl aria-label="Rows" className="divide-y">
        {line("Rows that will run", rows.toRun)}
        {line("Waiting for another column, then running", rows.waiting, rows.waiting > 0)}
        {line("Filled from your Skout data, free", rows.fromCache, rows.fromCache > 0)}
        {line("Already filled, run again", rows.rerun, rows.rerun > 0)}
        {line("Skipped: condition not met", rows.skipped.condition)}
        {line("Skipped: missing inputs", rows.skipped.missingInput)}
        {line("Skipped: suppressed or opted out", rows.skipped.suppressed)}
        {line("Skipped: already filled", rows.skipped.alreadyFilled, rows.skipped.alreadyFilled > 0)}
        {line("Skipped: over the maximum credits per row", rows.skipped.maxCredits, rows.skipped.maxCredits > 0)}
        {line("Skipped: not eligible for this action", rows.skipped.ineligible, rows.skipped.ineligible > 0)}
      </dl>
      {reasons.length ? (
        <ul className="list-inside list-disc text-muted-foreground" aria-label="Why rows are skipped">
          {reasons.map((r) => (
            <li key={r.reason}>
              {needsMessage(r.reason)} ({n(r.rows)} row{r.rows === 1 ? "" : "s"})
            </li>
          ))}
        </ul>
      ) : null}
      <dl aria-label="Cost" className="divide-y rounded-md bg-muted px-3 py-1">
        {line("Most Data Credits this could cost", dataCredits.max)}
        {line("Typical, from recent results", dataCredits.typical === null ? "Not enough history yet" : dataCredits.typical, column.type === "enrichment")}
        {line("Your Data Credit balance", dataCredits.available, column.type === "enrichment")}
        {line("AI actions used", aiActions.expected, column.type === "ai")}
        {line("AI actions left this month", aiActions.available, column.type === "ai")}
        {line("Premium AI actions for web research", aiActions.premium.expected, column.type === "ai" && aiActions.premium.expected > 0)}
        {line("Premium AI actions left", aiActions.premium.available, column.type === "ai" && aiActions.premium.expected > 0)}
      </dl>
      <p className="text-muted-foreground">
        {column.type === "ai"
          ? "AI columns use your plan’s AI actions, not Data Credits. Web research counts as premium AI usage as well."
          : column.type === "action"
            ? "Actions are free: they use no Data Credits."
            : "Data Credits are charged only when a value is found. Misses, errors, skipped rows and values reused from your Skout data are free, as are formula and action columns."}
      </p>
    </div>
  );
}
