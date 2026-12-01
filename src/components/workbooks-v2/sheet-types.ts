/** What the grid library is asked to draw and report. Kept apart from it so everything else can be tested without it. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SheetColumn {
  id: string;
  title: string;
  width: number;
  /** Has actions of its own, opened from its heading. */
  menu?: boolean;
}

export interface CellView {
  text: string;
  editable: boolean;
  loading?: boolean;
  /**
   * `invalid`: flagged or failed. `pending`: not saved or not finished. `suppressed`: a row columns will skip.
   * `attention`: needs a value filled in. `muted`: nothing found, or skipped.
   */
  tone?: "invalid" | "pending" | "suppressed" | "attention" | "muted";
  /** A label drawn under the value. */
  badge?: string;
}

export interface SheetSelection {
  /** The cell with the cursor. */
  col: number;
  row: number;
  /** Every selected block, the one with the cursor first. */
  ranges: Rect[];
}

export interface SheetProps {
  columns: SheetColumn[];
  rows: number;
  /** A new function whenever what it answers changes. */
  cell: (col: number, row: number) => CellView;
  /** The cells of a block, fetching rows that are not on screen, for copying. */
  loadCells: (rect: Rect) => Promise<CellView[][]>;
  onEdit: (col: number, row: number, text: string) => void;
  onClear: (ranges: Rect[]) => void;
  selection: SheetSelection | null;
  onSelection: (selection: SheetSelection | null) => void;
  onVisibleRows: (first: number, last: number) => void;
  height: number;
  /** How many columns stay in place on the left while the rest scroll. */
  freeze?: number;
  /** Ticked rows, as grid positions. */
  selectedRows?: number[];
  onSelectedRows?: (rows: number[]) => void;
  /** A column being dragged wider or narrower, and `done` once let go. */
  onResize?: (col: number, width: number, done: boolean) => void;
  onMove?: (from: number, to: number) => void;
  onHeaderMenu?: (col: number) => void;
}
