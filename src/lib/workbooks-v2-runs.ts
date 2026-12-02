import { ApiError, useApiFetch } from "./api-client";
import type { WorkbookColumn } from "./workbooks-v2-import";

/**
 * Running Workbooks V2 columns (WB2-076). The API decides what runs, what it may cost and who may start it; nothing
 * here works out a price, a skip or a balance. A run is started only from a preview the person has seen.
 */
export type RunScope = "all" | "empty" | "failed" | "selected" | "first10";

export const SCOPES: Array<{ value: RunScope; label: string }> = [
  { value: "all", label: "All rows" },
  { value: "empty", label: "Rows where this column is empty" },
  { value: "failed", label: "Rows that failed" },
  { value: "selected", label: "Selected rows" },
  { value: "first10", label: "First 10 rows" },
];
export const MAX_SELECTED_ROWS = 10_000;

export interface RunPreview {
  columnId: string;
  scope: RunScope;
  rows: {
    selected: number;
    toRun: number;
    waiting: number;
    fromCache: number;
    rerun: number;
    skipped: { missingInput: number; condition: number; suppressed: number; maxCredits: number; alreadyFilled: number; ineligible: number };
  };
  missingInputs: Array<{ reason: string; rows: number }>;
  dataCredits: { max: number; typical: number | null; available: number };
  aiActions: { expected: number; available: number; premium: { expected: number; available: number } };
  confirmation?: { required: boolean; summary: string; rows: number; exact: boolean; skipped: Array<{ code: string; reason: string; rows: number }>; token?: string };
  /** For actions: what is acted on. For a webhook, the origin the rows are sent to. */
  actionTarget?: string;
  requiresConfirmation: boolean;
  sourcesAvailable: boolean;
  previewToken: string;
}

export interface WorkbookRun {
  id: string;
  columnId: string;
  scope: string;
  status: "queued" | "running" | "paused" | "completed" | "cancelled" | "failed";
  pauseReason: string | null;
  rows: number;
  counts: { queued: number; running: number; found: number; notFound: number; skipped: number; error: number; cancelled: number };
  maxCredits: number;
  creditsUsed: number;
  aiActionsUsed: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface StartRun {
  columnId: string;
  scope: RunScope;
  rowIds?: number[];
  previewToken: string;
  confirmOverwrite?: boolean;
  confirmationToken?: string;
  /** The person chose to run only as many rows as the balance covers. */
  allowPartial?: boolean;
}

export type RunControl = "pause" | "resume" | "cancel";

export const isRunnable = (column: Pick<WorkbookColumn, "type">) => column.type === "enrichment" || column.type === "ai" || column.type === "action";
export const isActive = (run: Pick<WorkbookRun, "status">) => run.status === "queued" || run.status === "running";
export const isUnfinished = (run: Pick<WorkbookRun, "status">) => isActive(run) || run.status === "paused";
export const processed = (run: WorkbookRun) => Math.max(0, run.rows - run.counts.queued);
export const percent = (run: WorkbookRun) => (run.rows ? Math.floor((processed(run) / run.rows) * 100) : 0);
export const RUN_STATUS: Record<WorkbookRun["status"], string> = { queued: "Queued", running: "Running", paused: "Paused", completed: "Completed", cancelled: "Cancelled", failed: "Failed" };

/** The rows a preview says will be worked on: run now, run after another column, or filled for free. */
export const willRun = (preview: RunPreview) => preview.rows.toRun + preview.rows.waiting + preview.rows.fromCache;

/** True when a preview asks for confirmation but carries no token to confirm with, as the one inside a refusal does. */
export const lacksConfirmationToken = (preview: RunPreview) => Boolean(preview.confirmation?.required) && !preview.confirmation?.token;

/** A newer preview the API sent with its refusal, because the one confirmed no longer holds. */
export function previewFrom(error: unknown): RunPreview | null {
  if (!(error instanceof ApiError)) return null;
  const preview = (error.body as { details?: { preview?: RunPreview } } | undefined)?.details?.preview;
  return preview?.previewToken ? preview : null;
}
export const errorCode = (error: unknown) => (error instanceof ApiError ? (error.body as { code?: string } | undefined)?.code : undefined);

export const runsKey = (workbookId: string) => ["workbooks-v2", workbookId, "runs"] as const;

export function useRunsApi() {
  const fetchApi = useApiFetch();
  const base = (workbookId: string) => `/api/v1/workbooks-v2/${workbookId}/runs`;
  const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });
  return {
    preview: (workbookId: string, choice: { columnId: string; scope: RunScope; rowIds?: number[] }) =>
      fetchApi<{ data: RunPreview }>(`${base(workbookId)}/preview`, post(choice)).then((r) => r.data),
    start: (workbookId: string, body: StartRun) => fetchApi<{ data: WorkbookRun }>(base(workbookId), post(body)).then((r) => r.data),
    list: (workbookId: string) => fetchApi<{ data: WorkbookRun[] }>(base(workbookId)).then((r) => r.data),
    control: (workbookId: string, runId: string, action: RunControl) => fetchApi<{ data: WorkbookRun }>(`${base(workbookId)}/${runId}/${action}`, post({})).then((r) => r.data),
  };
}

/** Runs the live feed reports, written over the ones held, newest first. */
export function mergeRuns(held: WorkbookRun[] | undefined, changed: WorkbookRun[]): WorkbookRun[] | undefined {
  if (!held) return held;
  const byId = new Map(changed.map((r) => [r.id, r]));
  const kept = held.map((r) => byId.get(r.id) ?? r);
  const added = changed.filter((r) => !held.some((h) => h.id === r.id));
  return added.length ? [...added, ...kept] : kept;
}
