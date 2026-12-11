"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { columnsKey, detailKey } from "@/lib/workbooks-v2";
import { FROM_SKOUT, SOURCE_COLUMN, SUPPRESSED_NOTE, VERIFICATION, cellProblem, gridColumns } from "@/lib/workbooks-v2-grid";
import { useWorkbookImportApi, type WorkbookColumn } from "@/lib/workbooks-v2-import";
import { MAX_WINDOW, useWorkbookRowsApi, type WorkbookRow } from "@/lib/workbooks-v2-rows";
import { UNDO_PASTE_ROWS } from "@/lib/workbooks-v2-undo";
import { isArranged, isNarrowed, type RowsQuery } from "@/lib/workbooks-v2-view";
import { GridToolbar } from "./grid-toolbar";
import type { GridShape, Question, Tone } from "./grid-types";
import { ChooseColumnDialog, ConfirmClearDialog, CreateColumnsDialog } from "./paste-dialogs";
import { PasteRowsDialog } from "./paste-rows-dialog";
import { useCellSelection } from "./use-cell-selection";
import { useColumnActions } from "./use-column-actions";
import { useEditQueue } from "./use-edit-queue";
import { useGridCells } from "./use-grid-cells";
import { useGridChanges } from "./use-grid-changes";
import { useLiveCells } from "./use-live-cells";
import { useRowSelection } from "./use-row-selection";
import { rowsKey, useRowWindow } from "./use-row-window";
import { DeleteColumnDialog, DeleteRowsDialog } from "./delete-dialogs";
import { useUndo } from "./use-undo";
import { useWorkbookView } from "./use-workbook-view";
import { explainError } from "@/lib/workbooks-v2-errors";
import { useEditHint } from "@/lib/workbook-access";

export { CONFIRM_CLEAR_ABOVE } from "./use-grid-changes";

// Drawn on a canvas, so only ever in the browser.
const GlideSheet = dynamic(() => import("./glide-sheet"), { ssr: false, loading: () => <p className="text-sm text-muted-foreground">Loading the grid…</p> });

const n = (value: number) => value.toLocaleString("en-US");

interface Notice {
  workbookId: string;
  tone: Tone;
  text: string;
}

export interface WorkbookGridProps {
  workbook: { id: string; name: string };
  canEdit: boolean;
  /** The saved view chosen, where the page keeps it. */
  viewId?: string | null;
  onViewId?: (viewId: string | null) => void;
  /** Buttons that go in the grid's toolbar, such as adding rows. */
  actions?: (grid: GridContext) => ReactNode;
  /** Shown above a workbook that has no rows. */
  empty?: (grid: GridContext) => ReactNode;
  /** The details of a cell, shown beside the grid. */
  cellDetails?: (cell: { row: WorkbookRow; rowNumber: number; column: WorkbookColumn; close: () => void }) => ReactNode;
  /** A word after a column's name, such as a run's progress. */
  columnStatus?: Record<string, string>;
  /** A column's heading was clicked. Without this, or when it returns false, the columns panel opens. */
  onColumnMenu?: (column: WorkbookColumn) => boolean;
}

/** What the grid is showing, for the actions around it. */
export interface GridContext {
  pasteRows: () => void;
  /** Opens the columns panel at one column. */
  arrange: (columnId: string) => void;
  columns: WorkbookColumn[];
  hidden: ReadonlySet<string>;
  query: RowsQuery;
  /** Rows the grid shows, and all of the workbook's; undefined while loading. */
  counts: { shown: number | undefined; all: number | undefined };
  /** Ticked rows. `rowIds` is null when every shown row is ticked, including ones not loaded. */
  selection: { count: number; rowIds: number[] | null };
}

/**
 * The Workbooks V2 grid (WB2-022, WB2-071, WB2-072): rows fetched in windows, however many there are; typing, pasting,
 * clearing and undo; columns that can be resized, moved, frozen, hidden and renamed; ticked rows; and filtering,
 * sorting, search and saved views done by the API over every row. Changes are saved in order in the background. Rows
 * and columns are always addressed by id. While rows are filtered, sorted or searched, one cell is edited at a time and
 * none are added. Nothing here runs a column.
 */
export function WorkbookGrid({ workbook, canEdit, viewId: givenViewId, onViewId, actions, empty, cellDetails, columnStatus, onColumnMenu }: WorkbookGridProps) {
  const workbookId = workbook.id;
  const columnsApi = useWorkbookImportApi();
  const client = useQueryClient();
  const rowsApi = useWorkbookRowsApi();
  const authReady = useAuthReady();
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState({ first: 0, last: 30 });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [ownViewId, setOwnViewId] = useState<string | null>(null);
  const viewId = givenViewId === undefined ? ownViewId : givenViewId;
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [headerColumn, setHeaderColumn] = useState<string | null>(null);
  /** The cell whose details were closed, and one whose details were asked for. */
  const [detailsClosed, setDetailsClosed] = useState<string | null>(null);
  const [detailsAsked, setDetailsAsked] = useState<string | null>(null);

  const say = useCallback((tone: Tone, text: string) => setNotice({ workbookId, tone, text }), [workbookId]);
  const clearNotice = useCallback(() => setNotice(null), []);
  /** Row and column counts shown outside the grid. */
  const refreshList = useCallback(() => {
    void client.invalidateQueries({ queryKey: ["workbooks-v2"], exact: true });
    for (const queryKey of [["workbooks-v2", "list"], detailKey(workbookId)]) void client.invalidateQueries({ queryKey });
  }, [client, workbookId]);

  const columnsQuery = useQuery({ ...authQueryOptions, queryKey: columnsKey(workbookId), queryFn: () => columnsApi.columns(workbookId), enabled: authReady });
  const workbookColumns: WorkbookColumn[] = useMemo(() => columnsQuery.data ?? [], [columnsQuery.data]);
  const view = useWorkbookView(workbookId, workbookColumns, viewId, onViewId ?? setOwnViewId);
  const columnActions = useColumnActions(workbookId, workbookColumns, useCallback((message: string) => say("error", message), [say]));
  const columns = useMemo(
    () => gridColumns(workbookColumns, view.hidden).map((c) => ({ ...c, width: columnActions.widths[c.id] ?? c.width })),
    [workbookColumns, view.hidden, columnActions.widths]
  );
  const query = view.query;
  const arranged = isArranged(query);
  const narrowed = isNarrowed(query);
  const rows = useRowWindow(workbookId, visible, query, view.ready);
  useLiveCells(workbookId, rows.cursor);
  const { rowAt, indexOf } = rows;
  const undo = useUndo(workbookId);
  const { queue, saving } = useEditQueue(workbookId, undo, say, refreshList);

  const editable = columns.some((c) => c.editable);
  const total = rows.total ?? 0;
  /** Rows still being added show only in the workbook's own order, after all the others. */
  const pending = useMemo(() => (arranged ? [] : saving.pendingRows), [arranged, saving.pendingRows]);
  const held = total + pending.length;
  const editHint = useEditHint("Changing it needs permission to edit workbooks.");
  const canAdd = canEdit && editable && !arranged;
  const gridRows = held + (canAdd ? 1 : 0);
  const shape: GridShape = { workbookId, columns, workbookColumns, canEdit, arranged, editable, total, pending, held, gridRows, rows };

  const { selection, chooseCell, clear: clearCell, picked } = useCellSelection(shape);
  const { cell, loadCells, unsavedEdits } = useGridCells(shape, saving, queue, say);
  const { onEdit, onClear, submit, undoLast, append } = useGridChanges({
    grid: shape,
    queue,
    undo,
    cell,
    unsavedEdits,
    selection,
    picked,
    container,
    loading: columnsQuery.data === undefined || rows.total === undefined,
    say,
    ask: setQuestion,
    clearNotice,
    refreshList,
  });

  // A question left open when editing stops being offered (the window narrowed) is dropped, not left to act later.
  useEffect(() => {
    if (!canEdit) setQuestion(null);
  }, [canEdit]);

  // A different workbook starts clean.
  const openWorkbook = useRef(workbookId);
  useEffect(() => {
    // Only on moving to another workbook: on first showing, a notice may already be waiting.
    if (openWorkbook.current === workbookId) return;
    openWorkbook.current = workbookId;
    clearCell();
    setQuestion(null);
    setNotice(null);
    setVisible({ first: 0, last: 30 });
    setColumnsOpen(false);
    setOwnViewId(null);
  }, [workbookId, clearCell]);

  // Another arrangement of the rows starts at its top, with no cell selected.
  const arrangement = JSON.stringify(query);
  const shownArrangement = useRef(arrangement);
  useEffect(() => {
    if (shownArrangement.current === arrangement) return;
    shownArrangement.current = arrangement;
    clearCell();
    setNotice(null);
    setVisible({ first: 0, last: 30 });
  }, [arrangement, clearCell]);

  const chosen = selection ? columns[selection.col] : undefined;
  const chosenRow = selection && selection.row < total ? rowAt(selection.row) : undefined;
  const chosenCell = chosen && chosenRow ? chosenRow.cells[chosen.id] : undefined;
  const problem = cellProblem(chosenCell, workbookColumns.find((c) => c.id === chosen?.id));
  const loadError = columnsQuery.error ?? rows.error;
  const failure = saving.failure;
  const current = saving.waiting[0];
  const open = question && question.workbookId === workbookId ? question : null;
  const ticked = useRowSelection(workbookId, rowAt, indexOf, total, rows.version);
  const cellCount = selection ? selection.ranges.reduce((sum, r) => sum + r.width * r.height, 0) : 0;
  /** How many columns on the left stay put. */
  const freeze = columns.findIndex((c) => !c.frozen);
  const allHidden = !columns.length && workbookColumns.length > 0;
  /**
   * Deletes the ticked rows. Every shown row ticked under a filter is read from the API first, so what is deleted is
   * exactly what the person saw ticked. Undo cannot bring rows back, so this is asked about first.
   */
  const deleteTicked = useCallback(async () => {
    const ids: number[] = ticked.all ? [] : Array.from(ticked.ids);
    if (ticked.all) {
      while (ids.length < ticked.count) {
        const page = await rowsApi.query(workbookId, query, ids.length, MAX_WINDOW);
        if (!page.data.length) break;
        ids.push(...page.data.map((r) => r.id));
      }
    }
    if (!ids.length) return;
    let deleted = 0;
    try {
      for (let i = 0; i < ids.length; i += MAX_WINDOW) {
        deleted += (await rowsApi.deleteRows(workbookId, ids.slice(i, i + MAX_WINDOW))).data.deleted;
      }
      say("success", `Deleted ${n(deleted)} row${deleted === 1 ? "" : "s"}.`);
    } finally {
      // Whatever was deleted before a failure is gone, so the grid and the counts are read again either way.
      ticked.clear();
      clearCell();
      await client.invalidateQueries({ queryKey: rowsKey(workbookId) });
      refreshList();
    }
  }, [ticked, rowsApi, workbookId, query, say, clearCell, client, refreshList]);

  const context: GridContext = {
    pasteRows: () => setQuestion({ kind: "paste-rows", workbookId }),
    arrange: (columnId) => {
      setHeaderColumn(columnId);
      setColumnsOpen(true);
    },
    columns: workbookColumns,
    hidden: view.hidden,
    query,
    counts: { shown: rows.total, all: rows.all },
    selection: { count: ticked.count, rowIds: ticked.all ? null : Array.from(ticked.ids) },
  };
  // A result column's cell opens its details when selected; any other cell's are asked for.
  const chosenColumn = workbookColumns.find((c) => c.id === chosen?.id);
  const cellKey = chosenRow && chosen ? `${chosenRow.id}:${chosen.id}` : null;
  const detailed = Boolean(
    cellDetails && chosenRow && chosenColumn && cellKey !== detailsClosed && (chosenColumn.type === "enrichment" || chosenColumn.type === "ai" || chosenColumn.type === "action" || detailsAsked === cellKey)
  );

  return (
    <Card>
      <CardContent className="space-y-3 p-5">
        <GridToolbar
          workbookId={workbookId}
          canEdit={canEdit}
          columns={workbookColumns}
          view={view}
          columnActions={columnActions}
          counts={{ total: rows.total, all: rows.all, pending: pending.length, rows: ticked.count, cells: cellCount }}
          onClearSelection={ticked.clear}
          onDeleteRows={ticked.count ? () => setQuestion({ kind: "delete-rows", workbookId, count: ticked.count }) : undefined}
          onDeleteColumn={canEdit ? (column) => setQuestion({ kind: "delete-column", workbookId, columnId: column.id, name: column.name }) : undefined}
          canUndo={Boolean(undo.count || saving.waiting.length)}
          onUndo={undoLast}
          onColumnAdded={refreshList}
          columnsOpen={columnsOpen}
          onColumnsOpen={(next) => {
            setColumnsOpen(next);
            if (!next) setHeaderColumn(null);
          }}
          headerColumn={headerColumn}
          actions={actions?.(context)}
        />

        {failure ? (
          <Alert variant="error">
            <p>{explainError(failure.error, "A change couldn’t be saved.")}</p>
            <span className="mt-2 flex gap-2">
              <Button type="button" size="sm" disabled={!canEdit} title={canEdit ? undefined : editHint} onClick={() => queue.retry()}>
                Try again
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => queue.discard()}>
                Discard it
              </Button>
              {saving.waiting.length > 1 ? <span className="self-center text-xs">{n(saving.waiting.length - 1)} more waiting</span> : null}
            </span>
          </Alert>
        ) : current ? (
          <p role="status" className="text-sm text-muted-foreground">
            {current.kind === "task" ? current.label : "Saving…"}
          </p>
        ) : null}
        {notice && notice.workbookId === workbookId ? (
          <Alert variant={notice.tone}>
            <p>{notice.text}</p>
            <button type="button" className="mt-1 font-medium underline underline-offset-4" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </Alert>
        ) : null}

        {empty && canEdit && !narrowed && rows.total === 0 && !pending.length ? empty(context) : null}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div ref={container} className="min-w-0 flex-1 space-y-2">
          {loadError ? (
            <Alert
              variant="error"
              onRetry={() => {
                rows.retry();
                void columnsQuery.refetch();
              }}
            >
              {explainError(loadError, "The rows could not be loaded.")}
            </Alert>
          ) : columnsQuery.data === undefined || rows.total === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">
              {narrowed ? "Searching all rows…" : "Loading rows…"}
            </p>
          ) : allHidden ? (
            <p className="text-sm text-muted-foreground">Every column is hidden. Show one from the Columns button.</p>
          ) : !columns.length ? (
            canEdit ? (
              <div
                tabIndex={0}
                data-testid="paste-target"
                className="rounded-md border border-dashed border-border px-6 py-8 text-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                This workbook has no columns yet. Click here and paste, or add a column.
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">This workbook has no columns yet.</p>
            )
          ) : narrowed && !total ? (
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>{query.search ? `No rows match “${query.search.trim()}”${query.filters.length ? " and these filters" : ""}.` : "No rows match these filters."}</p>
              <Button type="button" size="sm" variant="outline" onClick={() => {
                  view.setSearch("");
                  view.setFilters([]);
                }}>
                {query.search ? "Clear search and filters" : "Clear filters"}
              </Button>
            </div>
          ) : !gridRows ? (
            <p className="text-sm text-muted-foreground">This workbook has no rows yet.</p>
          ) : (
            <GlideSheet
              key={`${workbookId}|${arrangement}`}
              columns={columns.map((c) => ({ id: c.id, title: columnStatus?.[c.id] ? `${c.name} · ${columnStatus[c.id]}` : c.name, width: c.width, ...(c.id === SOURCE_COLUMN ? {} : { menu: true }) }))}
              // Never every column: something has to be able to scroll.
              freeze={freeze > 0 ? freeze : 0}
              selectedRows={ticked.indices}
              onSelectedRows={(next) => {
                const unknown = ticked.change(next.filter((i) => i < total));
                if (unknown) say("warning", `${n(unknown)} row${unknown === 1 ? " has" : "s have"} not loaded yet and ${unknown === 1 ? "was" : "were"} not selected. Scroll to them first.`);
              }}
              onResize={
                canEdit
                  ? (col, width, done) => {
                      const column = columns[col];
                      if (!column || column.id === SOURCE_COLUMN) return;
                      if (done) void columnActions.resized(column.id, width);
                      else columnActions.resizing(column.id, width);
                    }
                  : undefined
              }
              onMove={
                canEdit
                  ? (from, to) => {
                      const moved = columns[from];
                      const onto = columns[to];
                      if (moved && onto && moved.id !== SOURCE_COLUMN && onto.id !== SOURCE_COLUMN) void columnActions.move(moved.id, onto.id);
                    }
                  : undefined
              }
              onHeaderMenu={(col) => {
                const column = columns[col];
                if (!column || column.id === SOURCE_COLUMN) return;
                const own = workbookColumns.find((c) => c.id === column.id);
                if (own && onColumnMenu?.(own)) return;
                setHeaderColumn(column.id);
                setColumnsOpen(true);
              }}
              rows={gridRows}
              cell={cell}
              loadCells={loadCells}
              onEdit={onEdit}
              onClear={onClear}
              selection={selection}
              onSelection={chooseCell}
              onVisibleRows={(first, last) => setVisible((v) => (v.first === first && v.last === last ? v : { first, last }))}
              height={Math.min(560, 40 + Math.max(gridRows, 6) * 44)}
            />
          )}
        </div>

        {detailed ? cellDetails!({ row: chosenRow!, rowNumber: selection!.row + 1, column: chosenColumn!, close: () => setDetailsClosed(cellKey) }) : null}
        </div>

        {chosen && selection ? (
          <p className="flex flex-wrap gap-x-2 text-xs" data-testid="cell-details">
            <span className="font-medium">
              Row {n(selection.row + 1)} · {chosen.name}
            </span>
            <span className="max-w-xl truncate">{cell(selection.col, selection.row).text}</span>
            {chosenCell?.foundVia === "cache" ? <span className="text-info">{FROM_SKOUT}</span> : null}
            {chosenCell?.foundVia === "cache" && chosenCell.verification ? <span>{VERIFICATION[chosenCell.verification] ?? chosenCell.verification}</span> : null}
            {problem ? <span className="text-warning">{problem}</span> : null}
            {chosenRow?.suppressed ? <span className="font-medium">{SUPPRESSED_NOTE}</span> : null}
            {cellDetails && cellKey && chosenColumn && !detailed ? (
              <button
                type="button"
                className="font-medium underline underline-offset-4"
                onClick={() => {
                  setDetailsClosed(null);
                  setDetailsAsked(cellKey);
                }}
              >
                Cell details
              </button>
            ) : null}
          </p>
        ) : null}
        {canEdit && arranged ? <p className="text-xs text-muted-foreground">Rows are filtered, searched or sorted. You can edit one cell at a time; clear these to add rows or paste.</p> : null}
        {!canEdit ? <p className="text-xs text-muted-foreground">You can look at this workbook. {editHint}</p> : null}
        {canAdd ? (
          <p className="text-xs text-muted-foreground">Type in the empty last row to add a row. To paste, select the first cell and press Ctrl+V (⌘V on a Mac).</p>
        ) : null}
      </CardContent>

      {canEdit && open?.kind === "paste-rows" ? (
        <PasteRowsDialog
          columns={columns}
          onAdd={(columnIds, values) => append(values, { columnIds })}
          onNew={(values) => setQuestion({ kind: "columns", workbookId, values })}
          onClose={() => setQuestion(null)}
        />
      ) : null}
      {canEdit && open?.kind === "choose" ? (
        <ChooseColumnDialog
          reason={open.reason}
          values={open.values}
          detected={open.detected}
          columns={columns}
          exclude={open.exclude}
          onAppend={(columnId) => append(open.values, { columnIds: [columnId] })}
          onCreate={(spec) => append(open.values, { create: [spec] })}
          onClose={() => setQuestion(null)}
        />
      ) : null}
      {canEdit && open?.kind === "columns" ? (
        <CreateColumnsDialog values={open.values} taken={workbookColumns.map((c) => c.name)} onCreate={(specs) => append(open.values, { create: specs })} onClose={() => setQuestion(null)} />
      ) : null}
      {canEdit && open?.kind === "delete-rows" ? (
        <DeleteRowsDialog count={open.count} onConfirm={deleteTicked} onClose={() => setQuestion(null)} />
      ) : null}
      {canEdit && open?.kind === "delete-column" ? (
        <DeleteColumnDialog
          name={open.name}
          onConfirm={async () => {
            await columnActions.remove(open.columnId);
            setColumnsOpen(false);
            clearCell();
            refreshList();
          }}
          onClose={() => setQuestion(null)}
        />
      ) : null}
      {canEdit && open?.kind === "clear" ? (
        <ConfirmClearDialog
          cells={open.cells}
          undoable={open.plans.every((p) => p.overlap <= UNDO_PASTE_ROWS)}
          onConfirm={() => {
            setQuestion(null);
            open.plans.forEach(submit);
          }}
          onClose={() => setQuestion(null)}
        />
      ) : null}
    </Card>
  );
}
