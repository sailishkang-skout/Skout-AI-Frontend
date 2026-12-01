import { useCallback, useMemo } from "react";
import type { Cells, EditQueue, QueueState } from "@/lib/workbooks-v2-edit-queue";
import { FROM_SKOUT, MAX_COPY_ROWS, SOURCE_COLUMN, SUPPRESSED, cellText, sourceText, withFormulas } from "@/lib/workbooks-v2-grid";
import type { WorkbookRow } from "@/lib/workbooks-v2-rows";
import { resultCell } from "@/lib/workbooks-v2-cells";
import type { GridShape, Say } from "./grid-types";
import type { CellView, Rect } from "./sheet-types";

const n = (value: number) => value.toLocaleString("en-US");

/** What the grid shows in each cell: saved values, changes still being saved, and formulas worked out from both. */
export function useGridCells({ columns, workbookColumns, canEdit, total, pending, gridRows, rows }: GridShape, saving: QueueState, queue: EditQueue, say: Say) {
  const { rowAt, fetchRow } = rows;

  /** Edits to saved rows that have not been saved yet, by row id. */
  const unsavedEdits = useMemo(() => {
    const byRow = new Map<number, Cells>();
    for (const change of saving.waiting) {
      if (change.kind !== "edit") continue;
      const id = typeof change.row === "number" ? change.row : queue.idOf(change.row.temp);
      if (id !== undefined) byRow.set(id, { ...byRow.get(id), ...change.cells });
    }
    return byRow;
  }, [saving.waiting, queue]);

  /** A saved row with its formulas worked out from what it shows now, once for each change to it. */
  const shown = useMemo(() => {
    const worked = new WeakMap<WorkbookRow, WorkbookRow>();
    return (saved: WorkbookRow) => {
      let row = worked.get(saved);
      if (!row) worked.set(saved, (row = withFormulas(saved, workbookColumns, unsavedEdits.get(saved.id))));
      return row;
    };
  }, [workbookColumns, unsavedEdits]);

  const cell = useCallback(
    (col: number, row: number): CellView => {
      const column = columns[col];
      if (!column) return { text: "", editable: false };
      const canType = canEdit && column.editable;
      if (row >= total) {
        const typed = pending[row - total];
        if (!typed) return { text: "", editable: canType };
        if (column.id === SOURCE_COLUMN) return { text: "Saving…", editable: false, tone: "pending" };
        return { text: typed.cells[column.id] ?? "", editable: canType, tone: "pending" };
      }
      const saved = rowAt(row);
      if (!saved) return { text: "", editable: false, loading: true };
      // The whole row is shaded, and labelled in its first column, which is the one in view.
      const label = saved.suppressed && col === 0 ? SUPPRESSED : null;
      const shade = saved.suppressed ? { tone: "suppressed" as const } : {};
      if (column.id === SOURCE_COLUMN) return { text: sourceText(saved), editable: false, ...shade };
      const edit = unsavedEdits.get(saved.id);
      if (edit && column.id in edit) return { text: edit[column.id] ?? "", editable: canType, tone: "pending" };
      const value = shown(saved).cells[column.id];
      // A column that is run shows each cell's state as well as its value.
      const kind = workbookColumns.find((c) => c.id === column.id)?.type;
      if (kind === "enrichment" || kind === "ai" || kind === "action") {
        const result = resultCell(value);
        const marked = label ?? result.badge;
        return { text: result.text, editable: false, ...(result.tone ? { tone: result.tone } : shade), ...(marked ? { badge: marked } : {}) };
      }
      const badge = label ?? (value?.foundVia === "cache" ? FROM_SKOUT : null);
      return {
        text: cellText(value?.value),
        editable: canType,
        ...shade,
        ...(value?.state === "error" ? { tone: "invalid" as const } : {}),
        ...(badge ? { badge } : {}),
      };
    },
    [columns, workbookColumns, canEdit, total, pending, rowAt, unsavedEdits, shown]
  );

  const loadCells = useCallback(
    async (rect: Rect): Promise<CellView[][]> => {
      const height = Math.max(0, Math.min(rect.height, gridRows - rect.y));
      if (height > MAX_COPY_ROWS) {
        say("warning", `Copy at most ${n(MAX_COPY_ROWS)} rows at a time. Select fewer rows, or use Export.`);
        throw new Error("Too many rows to copy");
      }
      const lines: CellView[][] = [];
      for (let row = rect.y; row < rect.y + height; row++) {
        const saved = row < total && !rowAt(row) ? await fetchRow(row) : undefined;
        lines.push(
          Array.from({ length: rect.width }, (_, i) => {
            const column = columns[rect.x + i];
            if (!saved || !column) return cell(rect.x + i, row);
            return { text: column.id === SOURCE_COLUMN ? sourceText(saved) : cellText(shown(saved).cells[column.id]?.value), editable: false };
          })
        );
      }
      return lines;
    },
    [gridRows, total, rowAt, fetchRow, columns, cell, say, shown]
  );

  return { cell, loadCells, unsavedEdits };
}
