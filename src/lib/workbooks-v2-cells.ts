import { needsMessage } from "./workbooks-v2-errors";
import { VERIFICATION, cellText } from "./workbooks-v2-grid";
import type { WorkbookCell } from "./workbooks-v2-rows";

/** How a result cell's state is shown (WB2-077). Words only: the API decides every state and reason. */
export type CellStateName = "queued" | "running" | "found" | "not_found" | "skipped" | "error" | "needs_input";
export type CellTone = "pending" | "invalid" | "attention" | "muted";

export const STATE_LABEL: Record<CellStateName, string> = {
  queued: "Queued",
  running: "Running",
  found: "Found",
  not_found: "Not found",
  skipped: "Skipped",
  error: "Error",
  needs_input: "Needs input",
};
const TONE: Partial<Record<CellStateName, CellTone>> = { queued: "pending", running: "pending", not_found: "muted", skipped: "muted", error: "invalid", needs_input: "attention" };

/**
 * Reasons in words, for the neutral codes the API gives where it sends no sentence. None names a data source: the API
 * never says which of Skout's was asked.
 */
const REASONS: Record<string, string> = {
  no_match: "No result was found. Check the values this row reads, or turn on another source in column settings.",
  quality_rule: "Results were found, but none passed this column’s quality rule. Change the rule in column settings, or retry later.",
  archived_skipped: "The old workbook skipped this row. Run the column to look it up.",
  column_failed: "The old workbook’s column failed for this row. Run the column to try again.",
  provider_error: "The data source couldn’t answer. Try this row again later.",
  max_credits: "Finding this would cost more than the column’s maximum credits per row. Raise the maximum in column settings.",
  missing_inputs: "A value this column reads is missing. Fill it in, or map another column in column settings.",
  no_providers: "No data source is available for this column. Check its sources in column settings.",
  verification_unavailable: "The result couldn’t be verified. Try this row again later.",
  condition: "This row doesn’t meet the column’s “Only run if” condition, so nothing was charged. Change the condition in column settings if this row should run.",
  suppressed: "This person is suppressed or has opted out, so this row is skipped. There is nothing to do.",
};

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Why a cell was missed, skipped, flagged or failed. Never the raw code. */
export function cellReason(cell: WorkbookCell | undefined): string | null {
  if (!cell || cell.state === "found" || cell.state === "queued" || cell.state === "running") return null;
  if (cell.reason) {
    const needs = needsMessage(cell.reason);
    return needs === cell.reason ? `${sentence(cell.reason)} Check the column’s settings and the values it reads.` : needs;
  }
  if (cell.errorCode && REASONS[cell.errorCode]) return REASONS[cell.errorCode]!;
  if (cell.state === "not_found") return REASONS.no_match!;
  if (cell.state === "needs_input") return REASONS.missing_inputs!;
  if (cell.state === "skipped") return "This row was skipped. Check the column’s settings, then retry it.";
  return "Something went wrong with this row. Try it again.";
}

export function confidenceText(confidence: number | null | undefined): string | null {
  if (typeof confidence !== "number" || !Number.isFinite(confidence)) return null;
  const share = confidence <= 1 ? confidence * 100 : confidence;
  return `${Math.round(Math.min(100, Math.max(0, share)))}% confidence`;
}

/**
 * Where a value came from, as far as a person may be told. A workspace's own provider is named, because the key is
 * theirs; anything else of Skout's is “Skout data”.
 */
export function sourceText(foundVia: string | null | undefined, names: Record<string, string> = {}): string | null {
  if (!foundVia) return null;
  if (foundVia === "cache") return "From your Skout data";
  if (foundVia.startsWith("own_key:")) {
    const provider = foundVia.slice("own_key:".length);
    // A key removed since is still the workspace's own, so it may still be named.
    return `Your own ${names[provider] ?? provider.charAt(0).toUpperCase() + provider.slice(1)} key`;
  }
  return "Skout data";
}

export interface ResultCell {
  text: string;
  tone?: CellTone;
  badge?: string;
}

/** What a result column's cell shows: its value, or its state where there is none, and one badge. */
export function resultCell(cell: WorkbookCell | undefined): ResultCell {
  if (!cell) return { text: "" };
  const state = cell.state as CellStateName;
  const value = cellText(cell.value);
  const tone = TONE[state];
  if (state !== "found") {
    const label = state === "needs_input" && cell.reason ? cell.reason : state === "running" ? "Running…" : (STATE_LABEL[state] ?? "");
    // A cell being run again keeps showing what it holds.
    return { text: value || label, ...(tone ? { tone } : {}), ...(value ? { badge: STATE_LABEL[state] } : {}) };
  }
  const badge = cell.foundVia === "cache" ? "From your Skout data" : cell.verification ? (VERIFICATION[cell.verification] ?? cell.verification) : confidenceText(cell.confidence);
  return { text: value, ...(badge ? { badge } : {}) };
}
