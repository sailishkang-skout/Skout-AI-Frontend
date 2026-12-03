import { AlertTriangle, Ban, CheckCircle2, Clock, Hand, Loader2, PauseCircle, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Review §13.2 — one way to show where any AI or automated operation stands (chat tool runs,
 * enrichment runs, Dexter plans, workflow runs), so the same state reads the same everywhere.
 * "ambiguous" means the outcome is unknown and a person must check before anything is retried.
 */
export type AiOperationStateValue =
  | "queued"
  | "running"
  | "paused"
  | "awaiting_approval"
  | "succeeded"
  | "partial"
  | "failed"
  | "cancelled"
  | "ambiguous";

type Tone = "default" | "success" | "warning" | "danger" | "info" | "muted";

const STATES: Record<AiOperationStateValue, { label: string; tone: Tone; Icon: typeof Clock; spin?: boolean }> = {
  queued: { label: "Queued", tone: "muted", Icon: Clock },
  running: { label: "Running", tone: "info", Icon: Loader2, spin: true },
  paused: { label: "Paused", tone: "muted", Icon: PauseCircle },
  awaiting_approval: { label: "Waiting for approval", tone: "warning", Icon: Hand },
  succeeded: { label: "Done", tone: "success", Icon: CheckCircle2 },
  partial: { label: "Done with errors", tone: "warning", Icon: AlertTriangle },
  failed: { label: "Failed", tone: "danger", Icon: XCircle },
  cancelled: { label: "Cancelled", tone: "muted", Icon: Ban },
  ambiguous: { label: "Needs a manual check", tone: "danger", Icon: AlertTriangle },
};

const ALIASES: Record<string, AiOperationStateValue> = {
  pending: "queued",
  waiting: "queued",
  in_progress: "running",
  processing: "running",
  completed: "succeeded",
  complete: "succeeded",
  done: "succeeded",
  sent: "succeeded",
  error: "failed",
  canceled: "cancelled",
  outcome_unknown: "ambiguous",
  unknown: "ambiguous",
};

/** Maps a backend status string to a standard state; unknown strings fall back to "queued". */
export function toAiOperationState(status: string | null | undefined): AiOperationStateValue {
  const s = (status ?? "").toLowerCase();
  if (s in STATES) return s as AiOperationStateValue;
  return ALIASES[s] ?? "queued";
}

export function AiOperationState({
  status,
  step,
  className,
}: {
  /** A backend status; mapped with toAiOperationState. */
  status: string | null | undefined;
  /** What a running operation is doing now, e.g. "Scoring row 40 of 120". */
  step?: string | null;
  className?: string;
}) {
  const state = toAiOperationState(status);
  const { label, tone, Icon, spin } = STATES[state];
  return (
    <Badge tone={tone} className={cn("gap-1", className)} data-state={state}>
      <Icon className={cn("h-3 w-3", spin && "animate-spin")} aria-hidden />
      {label}
      {state === "running" && step ? <span className="font-normal">· {step}</span> : null}
    </Badge>
  );
}
