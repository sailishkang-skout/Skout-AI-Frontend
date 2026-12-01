"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { when } from "@/lib/workbooks-v2";
import { STATE_LABEL, cellReason, confidenceText, sourceText, type CellStateName } from "@/lib/workbooks-v2-cells";
import { VERIFICATION, cellText } from "@/lib/workbooks-v2-grid";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import type { WorkbookRow } from "@/lib/workbooks-v2-rows";
import { isRunnable } from "@/lib/workbooks-v2-runs";

/**
 * Everything known about one result cell (WB2-077): its value, state, how sure, what it cost, when, and why it missed.
 * It sits beside the grid and takes no focus, so selecting and typing carry on.
 */
export function CellPanel({
  row,
  rowNumber,
  column,
  providerNames,
  canRun,
  retrying,
  onRetry,
  onClose,
}: {
  row: WorkbookRow;
  rowNumber: number;
  column: WorkbookColumn;
  /** The workspace's own providers' names, by id. */
  providerNames: Record<string, string>;
  canRun: boolean;
  /** A run of this column is already under way. */
  retrying: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const cell = row.cells[column.id];
  const state = cell?.state as CellStateName | undefined;
  const value = cell?.value;
  const reason = cellReason(cell);
  const source = sourceText(cell?.foundVia, providerNames);
  // Whether a retry would run, be skipped or cost anything is for the preview to say.
  const retry = canRun && isRunnable(column) && state !== undefined && state !== "queued" && state !== "running" && !row.suppressed;
  const item = (label: string, text: string | null | undefined) =>
    text ? (
      <div>
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="break-words">{text}</dd>
      </div>
    ) : null;

  return (
    <aside aria-label="Cell details" className="w-full shrink-0 space-y-3 rounded-md border bg-background p-3 text-sm lg:w-72">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">
          {column.name} · row {rowNumber.toLocaleString("en-US")}
        </h3>
        <Button type="button" size="sm" variant="ghost" aria-label="Close cell details" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>
      <dl className="space-y-2">
        <div>
          <dt className="text-muted-foreground">Value</dt>
          <dd className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words" data-testid="cell-value">
            {value !== null && typeof value === "object"
              ? Object.entries(value).map(([name, field]) => (
                  <span key={name} className="block">
                    <span className="text-muted-foreground">{name}: </span>
                    {cellText(field)}
                  </span>
                ))
              : cellText(value) || "No value"}
          </dd>
        </div>
        {item("State", state ? STATE_LABEL[state] : "Not run yet")}
        {item("Verification", cell?.verification ? (VERIFICATION[cell.verification] ?? cell.verification) : null)}
        {item("Confidence", confidenceText(cell?.confidence))}
        {item("Credits charged", cell && typeof cell.creditsCharged === "number" ? String(cell.creditsCharged) : null)}
        {item(state === "found" ? "Found" : "Last changed", cell?.updatedAt ? when(cell.updatedAt) : null)}
        {item("Source", source)}
        {item(state === "error" ? "Why it failed" : state === "skipped" ? "Why it was skipped" : state === "not_found" ? "Why nothing was found" : "Reason", reason)}
      </dl>
      {row.suppressed ? <p className="font-medium">This person is suppressed or has opted out. Columns skip this row.</p> : null}
      {retry ? (
        <Button type="button" size="sm" disabled={retrying} onClick={onRetry}>
          {state === "found" ? "Run this row again" : "Retry this row"}
        </Button>
      ) : null}
      {retry && retrying ? <p className="text-muted-foreground">This column has a run under way. Retry once it has finished.</p> : null}
    </aside>
  );
}
