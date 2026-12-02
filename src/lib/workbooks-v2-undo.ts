import type { WorkbookRow } from "./workbooks-v2-rows";

/**
 * Undo for what a person did in the grid (WB2-071; Workbooks PRD GRID-3): the last 20 edits, pastes and typed rows of
 * this tab. Only input cells can be typed into, so enrichment and action results are never undone. Before anything is
 * put back, the row is read again: a cell that no longer holds what the edit left there was changed since, by someone
 * or something else, and is left alone.
 */
export const UNDO_STEPS = 20;
/** A paste over more existing rows than this is not kept: putting each row back is one request. */
export const UNDO_PASTE_ROWS = 200;

export interface CellChange {
  rowId: number;
  columnId: string;
  /** What the cell held before, as it would be typed; null for an empty cell. */
  before: string | null;
  /** What it held once saved. */
  after: string | null;
}

export interface UndoStep {
  label: string;
  cells: CellChange[];
  /** Rows this step made, with what they held once saved. */
  rows: Array<{ rowId: number; cells: Record<string, string | null> }>;
}

/** A stored value as text that, typed again, stores the same value. */
export function typed(row: WorkbookRow | undefined, columnId: string): string | null {
  const value = row?.cells[columnId]?.value;
  if (value === undefined || value === null) return null;
  return typeof value === "object" ? null : String(value);
}

export class UndoStack {
  private steps: UndoStep[] = [];
  private listeners = new Set<() => void>();
  private size = 0;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  /** How many steps can be undone. */
  count = () => this.size;

  private changed() {
    this.size = this.steps.length;
    this.listeners.forEach((listener) => listener());
  }

  push(step: UndoStep) {
    const cells = step.cells.filter((c) => c.before !== c.after);
    if (!cells.length && !step.rows.length) return;
    this.steps = [...this.steps, { ...step, cells }].slice(-UNDO_STEPS);
    this.changed();
  }

  pop(): UndoStep | undefined {
    const step = this.steps.pop();
    if (step) this.changed();
    return step;
  }

  /** Puts a step back after a failure that undoing again could get past. */
  restore(step: UndoStep) {
    this.steps.push(step);
    this.changed();
  }
}

export interface UndoPlan {
  /** Cells to set back, by row. */
  edits: Array<{ rowId: number; cells: Record<string, string | null> }>;
  /** Rows to delete. */
  remove: number[];
  /** Cells and rows left as they are because they changed since, or can't be found. */
  kept: number;
}

/** What undoing a step may safely do, given the rows as they are now. */
export function planUndo(step: UndoStep, now: (rowId: number) => WorkbookRow | undefined): UndoPlan {
  const edits = new Map<number, Record<string, string | null>>();
  let kept = 0;
  for (const change of step.cells) {
    const row = now(change.rowId);
    if (!row || typed(row, change.columnId) !== change.after) {
      kept += 1;
      continue;
    }
    edits.set(change.rowId, { ...edits.get(change.rowId), [change.columnId]: change.before });
  }
  const remove: number[] = [];
  for (const made of step.rows) {
    const row = now(made.rowId);
    const untouched = row && Object.entries(made.cells).every(([columnId, value]) => typed(row, columnId) === value);
    // A row that has gained anything since, such as a run's result, is no longer just what was typed.
    const nothingElse = row && Object.keys(row.cells).every((columnId) => columnId in made.cells);
    if (untouched && nothingElse) remove.push(made.rowId);
    else kept += 1;
  }
  return { edits: Array.from(edits, ([rowId, cells]) => ({ rowId, cells })), remove, kept };
}
