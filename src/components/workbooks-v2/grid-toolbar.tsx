"use client";

import type { ReactNode } from "react";
import { Search, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { RowSource } from "@/lib/workbooks-v2-grid";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { isNarrowed, type RowFilter } from "@/lib/workbooks-v2-view";
import { AddColumnMenu } from "./add-column/add-column-menu";
import { SourceFilter } from "./source-filter";
import type { ColumnActions } from "./use-column-actions";
import type { WorkbookView } from "./use-workbook-view";
import { ColumnsPanel } from "./view/columns-panel";
import { FilterPanel } from "./view/filter-panel";
import { SortPanel } from "./view/sort-panel";
import { ViewsMenu } from "./view/views-menu";

const n = (value: number) => value.toLocaleString("en-US");

interface Props {
  workbookId: string;
  canEdit: boolean;
  columns: WorkbookColumn[];
  view: WorkbookView;
  columnActions: ColumnActions;
  counts: { total: number | undefined; all: number | undefined; pending: number; rows: number; cells: number };
  onClearSelection: () => void;
  /** Deletes the ticked rows; absent where this person may not edit. */
  onDeleteRows?: () => void;
  /** Asks to delete one column; absent where this person may not edit. */
  onDeleteColumn?: (column: WorkbookColumn) => void;
  canUndo: boolean;
  onUndo: () => void;
  onColumnAdded: () => void;
  columnsOpen: boolean;
  onColumnsOpen: (open: boolean) => void;
  headerColumn: string | null;
  actions?: ReactNode;
}

/** Above the grid: how many rows there are and are selected, undo, adding rows and columns, and what is shown. */
export function GridToolbar({ workbookId, canEdit, columns, view, columnActions, counts, onClearSelection, onDeleteRows, onDeleteColumn, canUndo, onUndo, onColumnAdded, columnsOpen, onColumnsOpen, headerColumn, actions }: Props) {
  const { query } = view;
  const narrowed = isNarrowed(query);
  const { total, all, pending, rows: ticked, cells } = counts;
  const sources = query.filters.flatMap((f) => (f.type === "source" ? (f.sources as RowSource[]) : []));
  const filterBySource = (next: RowSource[]) => {
    const others = query.filters.filter((f) => f.type !== "source");
    const chosen: RowFilter[] = next.length ? [{ type: "source", sources: next }] : [];
    view.setFilters([...others, ...chosen]);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Rows</h2>
          <p className="text-sm text-muted-foreground" data-testid="row-count" aria-live="polite">
            {total === undefined ? "Loading rows…" : narrowed ? `${n(total)} of ${n(all ?? total)} row${all === 1 ? "" : "s"}` : `${n(total)} row${total === 1 ? "" : "s"}`}
            {pending ? ` · ${n(pending)} being added` : ""}
            {ticked ? ` · ${n(ticked)} row${ticked === 1 ? "" : "s"} selected` : ""}
            {cells > 1 ? ` · ${n(cells)} cells selected` : ""}
            {ticked ? (
              <button type="button" className="ml-2 font-medium underline underline-offset-4" onClick={onClearSelection}>
                Clear selection
              </button>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && onDeleteRows && ticked ? (
            <Button type="button" size="sm" variant="outline" onClick={onDeleteRows}>
              <Trash2 aria-hidden />
              {`Delete ${n(ticked)} row${ticked === 1 ? "" : "s"}`}
            </Button>
          ) : null}
          {canEdit ? (
            <Button type="button" size="sm" variant="outline" disabled={!canUndo} onClick={onUndo} title="Undo (Ctrl+Z, or ⌘Z on a Mac)">
              <Undo2 aria-hidden />
              Undo
            </Button>
          ) : null}
          {actions}
          {canEdit ? (
            <span data-tour="add-column">
              <AddColumnMenu key={workbookId} workbookId={workbookId} columns={columns} onAdded={onColumnAdded} />
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ViewsMenu key={`views-${workbookId}`} view={view} canEdit={canEdit} />
        <FilterPanel key={`filter-${workbookId}`} columns={columns} filters={query.filters} onChange={view.setFilters} />
        <SourceFilter key={workbookId} chosen={sources} onChange={filterBySource} />
        <SortPanel columns={columns} sorts={query.sorts} onChange={view.setSorts} />
        <ColumnsPanel columns={columns} view={view} actions={columnActions} canEdit={canEdit} open={columnsOpen} onOpen={onColumnsOpen} focus={headerColumn} onDelete={onDeleteColumn} />
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search this workbook" placeholder="Search this workbook" className="pl-9" maxLength={200} value={view.search} onChange={(e) => view.setSearch(e.target.value)} />
        </div>
        {narrowed || query.sorts.length ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              view.setSearch("");
              view.setFilters([]);
              view.setSorts([]);
            }}
          >
            <X aria-hidden />
            Clear filters and sorting
          </Button>
        ) : null}
      </div>
    </>
  );
}
