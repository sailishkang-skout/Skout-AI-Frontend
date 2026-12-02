import { useCallback, useEffect, useRef, useState } from "react";
import type { GridShape } from "./grid-types";
import type { SheetSelection } from "./sheet-types";

/** The cell a person chose, by row and column id as well as position. */
export interface PickedCell {
  col: number;
  row: number;
  rowId: number;
  columnId: string;
}

export function useCellSelection({ columns, total, rows }: Pick<GridShape, "columns" | "total" | "rows">) {
  const { rowAt, indexOf } = rows;
  const [selection, setSelection] = useState<SheetSelection | null>(null);

  // The cell a person chose, by ids. If rows move while they type, what they typed still goes to that row and column.
  const picked = useRef<{ col: number; row: number; rowId: number; columnId: string } | null>(null);
  /** The row and column the selection is on, to follow them when they move. */
  const followed = useRef<{ rowId: number; columnId: string } | null>(null);
  const chooseCell = useCallback(
    (next: SheetSelection | null) => {
      setSelection(next);
      const column = next && columns[next.col];
      const saved = next && next.row < total ? rowAt(next.row) : undefined;
      followed.current = column && saved ? { rowId: saved.id, columnId: column.id } : null;
      picked.current = next && followed.current ? { col: next.col, row: next.row, ...followed.current } : null;
    },
    [columns, total, rowAt]
  );
  // The selected cell stays on its row and column when the rows are read again or the columns change.
  const columnOrder = columns.map((c) => c.id).join(",");
  useEffect(() => {
    if (!selection) return;
    const at = rowAt(selection.row);
    const column = columns[selection.col];
    const was = followed.current;
    if (!was) {
      if (at && column) followed.current = { rowId: at.id, columnId: column.id };
      return;
    }
    if (!at || (at.id === was.rowId && column?.id === was.columnId)) return;
    const row = indexOf(was.rowId);
    const col = columns.findIndex((c) => c.id === was.columnId);
    if (row === undefined || col < 0) {
      followed.current = null;
      setSelection(null);
    } else setSelection({ col, row, ranges: [{ x: col, y: row, width: 1, height: 1 }] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the rows or the columns change, not the selection
  }, [rows.version, columnOrder]);

  const clear = useCallback(() => {
    followed.current = null;
    picked.current = null;
    setSelection(null);
  }, []);

  return { selection, chooseCell, clear, picked };
}
