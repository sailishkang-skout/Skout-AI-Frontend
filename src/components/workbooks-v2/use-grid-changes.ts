import { useCallback, useEffect, type MutableRefObject, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api-client";
import { columnsKey } from "@/lib/workbooks-v2";
import { detectType, parseClipboard } from "@/lib/workbooks-v2-clipboard";
import type { Cells, EditQueue } from "@/lib/workbooks-v2-edit-queue";
import { incompatibleMessage, pasteSummary, planPaste, tooLarge, tooLargeToClear, type IncompatibleColumn, type PastePlan } from "@/lib/workbooks-v2-grid";
import { useWorkbookRowsApi, type PasteBody, type WorkbookRow } from "@/lib/workbooks-v2-rows";
import { UNDO_PASTE_ROWS, typed, type CellChange, type UndoStep } from "@/lib/workbooks-v2-undo";
import type { GridShape, Question, Say } from "./grid-types";
import type { NewColumnSpec } from "./paste-dialogs";
import type { CellView, Rect, SheetSelection } from "./sheet-types";
import type { PickedCell } from "./use-cell-selection";
import { rowsKey } from "./use-row-window";
import { madeRow, type Undo } from "./use-undo";
import { explainError } from "@/lib/workbooks-v2-errors";
import { useEditHint } from "@/lib/workbook-access";

const n = (value: number) => value.toLocaleString("en-US");
const newKey = () => crypto.randomUUID();
/** Clearing more cells than this at once is confirmed first. */
export const CONFIRM_CLEAR_ABOVE = 50;
/** Pasting and clearing blocks write to rows that sit next to each other, which filtered or sorted rows may not. */
export const ARRANGED_NOTE = "Clear the filters, sorting and search to paste or to clear several cells at once: rows that sit together here may not in the workbook.";
const TOO_LARGE_TO_UNDO = ` A paste over more than ${UNDO_PASTE_ROWS} existing rows can’t be undone.`;
/** A paste making more rows than this is not kept for undoing. */
const UNDO_ADDED_ROWS = 10_000;

interface Options {
  grid: GridShape;
  queue: EditQueue;
  undo: Undo;
  cell: (col: number, row: number) => CellView;
  unsavedEdits: Map<number, Cells>;
  selection: SheetSelection | null;
  picked: MutableRefObject<PickedCell | null>;
  /** The element a paste or undo must be aimed at to be the grid's. */
  container: RefObject<HTMLDivElement | null>;
  loading: boolean;
  say: Say;
  ask: (question: Question | null) => void;
  clearNotice: () => void;
  refreshList: () => void;
}

/** Everything that changes rows from the grid: typing, pasting, clearing and undoing. */
export function useGridChanges({ grid, queue, undo, cell, unsavedEdits, selection, picked, container, loading, say, ask, clearNotice, refreshList }: Options) {
  const { workbookId, columns, canEdit, arranged, editable, total, pending, held, rows } = grid;
  const { rowAt, fetchRow, indexOf } = rows;
  const api = useWorkbookRowsApi();
  const client = useQueryClient();
  const editHint = useEditHint("Ask a workspace owner or admin for permission to edit workbooks.");

  const onEdit = useCallback(
    (col: number, row: number, text: string) => {
      const chosen = picked.current?.col === col && picked.current.row === row ? picked.current : null;
      const column = chosen ? columns.find((c) => c.id === chosen.columnId) : columns[col];
      if (!canEdit || !column?.editable) return;
      const empty = text.trim() === "";
      if (!chosen && row >= held) {
        if (arranged) return;
        // Nothing typed, no row.
        if (!empty) queue.push({ kind: "add", key: newKey(), temp: newKey(), cells: { [column.id]: text } });
        return;
      }
      // Where the chosen row is now, which may not be where it was.
      const at = chosen ? (indexOf(chosen.rowId) ?? -1) : row;
      if (at < 0) return say("warning", "That row is no longer here, so your change was not saved. Check the row and try again.");
      const shown = cell(columns.indexOf(column), at);
      if (shown.loading || shown.text === text) return;
      const saved = at < total ? rowAt(at) : undefined;
      const target = at < total ? saved?.id : { temp: pending[at - total]!.temp };
      if (target === undefined) return;
      const unsaved = typeof target === "number" ? unsavedEdits.get(target) : pending[at - total]!.cells;
      const before = unsaved && column.id in unsaved ? (unsaved[column.id] ?? null) : typed(saved, column.id);
      queue.push({ kind: "edit", key: newKey(), row: target, cells: { [column.id]: empty ? null : text }, before: { [column.id]: before } });
    },
    [columns, canEdit, arranged, held, total, pending, cell, rowAt, indexOf, unsavedEdits, queue, say, picked]
  );

  /** Queues one paste. `start` is looked up now where the rows are saved, and when its turn comes where they are not. */
  const queuePaste = useCallback(
    (label: string, build: () => Promise<PasteBody>, outside: number, list?: { values: string[][] }, over?: () => Promise<number[] | null>) => {
      const key = newKey();
      let body: PasteBody | undefined;
      /** What the rows under the paste held, read just before it is first sent; null when too many to keep. */
      let before: WorkbookRow[] | null | undefined;
      let unread = false;
      clearNotice();
      queue.push({
        kind: "task",
        key,
        label,
        run: async () => {
          // Built once, so that a retry sends exactly the same request under the same key.
          body ??= await build();
          if (before === undefined) {
            // Not being able to read the old values must not stop the paste; it just can't be undone.
            before = await readUnder(over).catch(() => undefined);
            if (before === undefined) unread = true;
            before ??= null;
          }
          const { data } = await api.paste(workbookId, body, key);
          // Remembering how to undo it must not make a paste that was saved look like one that failed.
          const kept = await rememberPaste(before, body.columnIds, data.addedRowIds ?? []).catch(() => false);
          await client.invalidateQueries({ queryKey: rowsKey(workbookId) });
          refreshList();
          const summary = pasteSummary(data, outside, columns);
          say(summary.tone, summary.text + (kept ? "" : before === null && !unread ? TOO_LARGE_TO_UNDO : " This paste can’t be undone."));
        },
        refused: (error) => {
          const answer = (error instanceof ApiError ? error.body : undefined) as { code?: string; details?: { columns?: IncompatibleColumn[] } } | undefined;
          const wrong = answer?.code === "INCOMPATIBLE_COLUMN" ? answer.details?.columns : undefined;
          if (wrong?.length && list) {
            ask({ kind: "choose", workbookId, reason: incompatibleMessage(wrong[0]!, columns), values: list.values, detected: wrong[0]!.looksLike, exclude: wrong[0]!.columnId });
          } else if (wrong?.length) {
            say("error", `Nothing was pasted. ${wrong.map((w) => incompatibleMessage(w, columns)).join(" ")} Check which cell you pasted into.`);
          } else {
            say("error", explainError(error, "Nothing was pasted."));
          }
          void client.invalidateQueries({ queryKey: rowsKey(workbookId) });
        },
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `undo` is the same for one workbook
    [queue, api, workbookId, client, refreshList, columns, say]
  );

  /** The rows a paste will write over, as they are; null when there are too many to keep. */
  const readUnder = async (over: (() => Promise<number[] | null>) | undefined) => {
    const ids = over ? await over() : [];
    return ids === null ? null : ids.length ? Array.from((await undo.read(ids)).values()) : [];
  };

  /** Records a saved paste for undo. False when it is too large to keep. */
  const rememberPaste = async (before: WorkbookRow[] | null, columnIds: string[], added: number[]) => {
    if (before === null || added.length > UNDO_ADDED_ROWS) return false;
    if (!before.length && !added.length) return true;
    const now = await undo.read([...before.map((r) => r.id), ...added]);
    const cells: CellChange[] = before.flatMap((row) =>
      now.has(row.id) ? columnIds.map((columnId) => ({ rowId: row.id, columnId, before: typed(row, columnId), after: typed(now.get(row.id), columnId) })) : []
    );
    undo.stack.push({ label: "a paste", cells, rows: added.flatMap((id) => (now.has(id) ? [madeRow(now.get(id)!)] : [])) });
    return true;
  };

  const submit = useCallback(
    (plan: PastePlan) => {
      if (!canEdit) return;
      const { columnIds, values, row, overlap, outside } = plan;
      const idAt = (index: number): (() => Promise<number | undefined>) => {
        if (index >= total) {
          const temp = pending[index - total]!.temp;
          return async () => queue.idOf(temp);
        }
        const shown = rowAt(index);
        const found = shown ? Promise.resolve(shown.id) : fetchRow(index).then((r) => r?.id);
        // Reported when the paste's turn comes.
        found.catch(() => {});
        return () => found;
      };
      const ends = overlap ? [idAt(row), idAt(row + overlap - 1)] : null;
      queuePaste(
        `Pasting ${n(values.length)} row${values.length === 1 ? "" : "s"}…`,
        async () => {
          if (!ends) return { columnIds, values };
          const [rowId, endRowId] = await Promise.all(ends.map((end) => end()));
          if (rowId === undefined || endRowId === undefined) {
            throw new ApiError("The rows changed while you were pasting. Check where you want to paste and try again.", 409);
          }
          return { columnIds, values, start: { rowId, endRowId, rows: overlap } };
        },
        outside,
        columnIds.length === 1 ? { values } : undefined,
        async () => {
          if (overlap > UNDO_PASTE_ROWS) return null;
          const ids: number[] = [];
          for (let index = row; index < row + overlap; index++) {
            const id = index < total ? (rowAt(index)?.id ?? (await fetchRow(index))?.id) : queue.idOf(pending[index - total]!.temp);
            if (id !== undefined) ids.push(id);
          }
          return ids;
        }
      );
    },
    [canEdit, total, pending, rowAt, fetchRow, queue, queuePaste]
  );

  /** Puts back the last edit, paste or typed row, after whatever is still being saved. */
  const undoLast = useCallback(() => {
    if (!canEdit || (!undo.stack.count() && !queue.snapshot().waiting.length)) return;
    let step: UndoStep | undefined;
    clearNotice();
    queue.push({
      kind: "task",
      key: newKey(),
      label: "Undoing…",
      run: async () => {
        step ??= undo.stack.pop();
        if (!step) return say("warning", "There is nothing to undo. Undo covers the changes you made in this tab.");
        const plan = await undo.apply(step);
        await client.invalidateQueries({ queryKey: rowsKey(workbookId) });
        refreshList();
        const kept = plan.kept ? ` ${n(plan.kept)} ${plan.kept === 1 ? "cell or row was" : "cells or rows were"} left as they are, because they have changed since.` : "";
        say(plan.kept ? "warning" : "success", `${plan.edits.length || plan.remove.length ? `Undid ${step.label}.` : "Nothing was undone."}${kept}`);
      },
      refused: (error) => {
        say("error", explainError(error, "That could not be undone."));
        void client.invalidateQueries({ queryKey: rowsKey(workbookId) });
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `undo` is the same for one workbook
  }, [canEdit, queue, say, client, workbookId, refreshList]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      // In a cell being typed in, undo is the text field's own.
      const at = document.activeElement;
      if (!container.current?.contains(at) || at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      undoLast();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoLast, container]);

  const paste = useCallback(
    (text: string) => {
      if (!canEdit) return say("warning", `You can look at this workbook but not change it. ${editHint}`);
      if (loading) return say("warning", "The workbook is still loading. Paste again in a moment.");
      if (arranged) return say("warning", ARRANGED_NOTE);
      const block = parseClipboard(text);
      if (!block.length) return say("warning", "There was nothing to paste. Copy some cells, then paste again.");
      if (!editable) {
        const big = tooLarge(block);
        return big ? say("error", big) : ask({ kind: "columns", workbookId, values: block });
      }
      if (!selection) return say("warning", "Select the cell where the paste should start, then paste again.");
      const { x, y } = selection.ranges[0]!;
      const outcome = planPaste(block, columns, { col: x, row: y }, held);
      if (outcome.kind === "refused") return say("error", outcome.message);
      if (outcome.kind === "choose") {
        return ask({ kind: "choose", workbookId, reason: `“${columns[x]?.name}” can't be edited.`, values: outcome.values, detected: detectType(outcome.values.map((line) => line[0]!)) });
      }
      submit(outcome.plan);
    },
    [canEdit, editHint, loading, arranged, editable, selection, columns, held, workbookId, say, submit, ask]
  );

  // The paste event goes to whatever has focus; only one aimed at the grid is ours. A paste into the open cell editor,
  // a dialog or another field on the page is left alone.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (!container.current?.contains(document.activeElement)) return;
      const text = event.clipboardData?.getData("text/plain");
      if (!text) return;
      event.preventDefault();
      paste(text);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [paste, container]);

  /** Delete and Backspace on a selection. */
  const onClear = useCallback(
    (ranges: Rect[]) => {
      if (!canEdit) return;
      if (arranged && ranges.some((r) => r.width * r.height > 1)) return say("warning", ARRANGED_NOTE);
      const plans: PastePlan[] = [];
      for (const range of ranges) {
        if (range.width === 1 && range.height === 1) {
          if (range.y < held) onEdit(range.x, range.y, "");
          continue;
        }
        const columnIds = columns.slice(range.x, range.x + range.width).filter((c) => c.editable).map((c) => c.id);
        const end = Math.min(range.y + range.height, held);
        if (!columnIds.length || end <= range.y) continue;
        const big = tooLargeToClear(end - range.y, columnIds.length);
        if (big) return say("error", big);
        plans.push({ columnIds, values: Array.from({ length: end - range.y }, () => columnIds.map(() => "")), row: range.y, overlap: end - range.y, outside: 0 });
      }
      const cells = plans.reduce((sum, p) => sum + p.overlap * p.columnIds.length, 0);
      // A large selection is easy to clear by mistake, so it is confirmed first.
      if (cells > CONFIRM_CLEAR_ABOVE) ask({ kind: "clear", workbookId, cells, plans });
      else plans.forEach(submit);
    },
    [canEdit, arranged, held, onEdit, columns, say, submit, workbookId, ask]
  );

  const createColumns = async (specs: NewColumnSpec[], key: string) => {
    const ids: string[] = [];
    for (let i = 0; i < specs.length; i++) ids.push((await api.addColumn(workbookId, specs[i]!, `${key}-${i}`)).data.id);
    await client.invalidateQueries({ queryKey: columnsKey(workbookId) });
    refreshList();
    return ids;
  };
  /** Adds a list or block as new rows, after making any columns it needs. */
  const append = (values: string[][], target: { columnIds: string[] } | { create: NewColumnSpec[] }) => {
    if (!canEdit) return;
    ask(null);
    const columnsKey = newKey();
    queuePaste(
      `Pasting ${n(values.length)} row${values.length === 1 ? "" : "s"}…`,
      async () => ({ columnIds: "columnIds" in target ? target.columnIds : await createColumns(target.create, columnsKey), values }),
      0
    );
  };

  return { onEdit, onClear, submit, undoLast, append };
}
