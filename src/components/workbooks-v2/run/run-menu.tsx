"use client";

import { ChevronDown, Play, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { SCOPES, isRunnable, type RunScope } from "@/lib/workbooks-v2-runs";
import { Popover } from "../popover";
import { hasSettings } from "../settings/settings-panel";

const item = "block w-full rounded px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

/** A column's run choices. "Selected rows" needs rows to be ticked. */
function Scopes({ selected, onRun }: { selected: number; onRun: (scope: RunScope) => void }) {
  return (
    <ul>
      {SCOPES.map((scope) => (
        <li key={scope.value}>
          <button type="button" className={item} disabled={scope.value === "selected" && !selected} onClick={() => onRun(scope.value)}>
            {scope.value === "selected" ? (selected ? `Run selected rows (${selected.toLocaleString("en-US")})` : "Run selected rows (tick rows first)") : scope.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** "Run" in the toolbar (WB2-076): every column that can be run, reachable by keyboard. Choosing opens the preview. */
export function RunMenu({ columns, selected, onRun, onSettings }: { columns: WorkbookColumn[]; selected: number; onRun: (column: WorkbookColumn, scope: RunScope) => void; onSettings: (column: WorkbookColumn) => void }) {
  const runnable = columns.filter(isRunnable);
  return (
    <Popover name="Run a column" icon={<Play aria-hidden />} label={<>Run<ChevronDown aria-hidden /></>}>
      {(close) =>
        runnable.length ? (
          <div className="max-h-96 space-y-3 overflow-y-auto">
            {runnable.map((column) => (
              <section key={column.id} aria-label={`Run column ${column.name}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">Run “{column.name}”</h3>
                  {hasSettings(column) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Settings for ${column.name}`}
                      onClick={() => {
                        close();
                        onSettings(column);
                      }}
                    >
                      <Settings2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
                <Scopes
                  selected={selected}
                  onRun={(scope) => {
                    close();
                    onRun(column, scope);
                  }}
                />
              </section>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">Add an enrichment, AI or action column to have something to run.</p>
        )
      }
    </Popover>
  );
}

/** What a column's heading opens: run it, change its settings, or arrange it. */
export function ColumnMenu({
  column,
  selected,
  canRun,
  onRun,
  onSettings,
  onArrange,
  onClose,
}: {
  column: WorkbookColumn;
  selected: number;
  canRun: boolean;
  onRun: (scope: RunScope) => void;
  onSettings: () => void;
  onArrange: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={`Column “${column.name}”`}>
      <div className="space-y-3 text-sm">
        {canRun ? (
          <section aria-label="Run column">
            <h3 className="font-semibold">Run column</h3>
            <Scopes selected={selected} onRun={onRun} />
          </section>
        ) : (
          <p className="text-muted-foreground">Running columns is for workspace owners and admins.</p>
        )}
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {hasSettings(column) ? (
            <Button type="button" variant="outline" onClick={onSettings}>
              Column settings
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={onArrange}>
            Rename, move or hide
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
