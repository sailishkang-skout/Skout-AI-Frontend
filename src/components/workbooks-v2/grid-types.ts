import type { GridColumnInfo, PastePlan } from "@/lib/workbooks-v2-grid";
import type { DataType, WorkbookColumn } from "@/lib/workbooks-v2-import";
import type { PendingRow } from "@/lib/workbooks-v2-edit-queue";
import type { useRowWindow } from "./use-row-window";

/** What the grid is made of at this moment, as its hooks read it. */
export interface GridShape {
  workbookId: string;
  /** The columns shown, in order. */
  columns: GridColumnInfo[];
  /** All of the workbook's columns, hidden ones too. */
  workbookColumns: WorkbookColumn[];
  canEdit: boolean;
  /** Filtered, searched or sorted. */
  arranged: boolean;
  /** Has a column that can be typed in. */
  editable: boolean;
  /** Saved rows the grid shows. */
  total: number;
  /** Rows typed but not created yet. */
  pending: PendingRow[];
  /** Saved and pending rows together; the empty row comes after them. */
  held: number;
  /** `held`, plus the empty row where there is one. */
  gridRows: number;
  rows: ReturnType<typeof useRowWindow>;
}

export type Tone = "success" | "warning" | "error";
export type Say = (tone: Tone, text: string) => void;

export type Question =
  | { kind: "choose"; workbookId: string; reason: string; values: string[][]; detected: DataType | null; exclude?: string }
  | { kind: "columns"; workbookId: string; values: string[][] }
  | { kind: "paste-rows"; workbookId: string }
  | { kind: "clear"; workbookId: string; cells: number; plans: PastePlan[] }
  | { kind: "delete-rows"; workbookId: string; count: number }
  | { kind: "delete-column"; workbookId: string; columnId: string; name: string };
