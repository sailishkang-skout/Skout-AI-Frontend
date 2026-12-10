"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Columns3, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_COLUMN_NAME, type WorkbookColumn } from "@/lib/workbooks-v2-import";
import { Popover } from "../popover";
import type { ColumnActions } from "../use-column-actions";
import type { WorkbookView } from "../use-workbook-view";

/**
 * Every column, with what can be done to it: show or hide, rename, move, freeze, delete. The same actions a column's
 * heading opens, reachable by keyboard. Dragging and resizing are on the grid itself.
 */
export function ColumnsPanel({
  columns,
  view,
  actions,
  canEdit,
  open,
  onOpen,
  focus,
  onDelete,
}: {
  columns: WorkbookColumn[];
  view: WorkbookView;
  actions: ColumnActions;
  canEdit: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** The column whose heading was clicked. */
  focus: string | null;
  /**
   * Asks to delete a column. The window belongs to the grid, not to this panel: a window opened inside the panel is
   * taken down with it the moment the pointer goes down outside, before the button it was opened from can act.
   */
  onDelete?: (column: WorkbookColumn) => void;
}) {
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const focused = useRef<HTMLInputElement>(null);
  const hidden = columns.filter((c) => view.hidden.has(c.id)).length;
  useEffect(() => {
    if (open && focus) focused.current?.focus();
    if (!open) setRenaming(null);
  }, [open, focus]);

  /** In a saved view hiding belongs to the view; otherwise an editor hides the column for everyone. */
  const show = async (column: WorkbookColumn, shown: boolean) => {
    view.setHidden(column.id, !shown);
    if (view.selected || !canEdit) return;
    await actions.update(column.id, { hidden: !shown });
    view.forgetHidden(column.id);
  };
  const rename = async (event: FormEvent) => {
    event.preventDefault();
    if (!renaming?.name.trim()) return;
    const taken = columns.some((c) => c.id !== renaming.id && c.name.trim().toLowerCase() === renaming.name.trim().toLowerCase());
    if (taken) return;
    if (await actions.update(renaming.id, { name: renaming.name.trim() })) setRenaming(null);
  };
  const duplicate = renaming ? columns.some((c) => c.id !== renaming.id && c.name.trim().toLowerCase() === renaming.name.trim().toLowerCase()) : false;

  return (
    <Popover name="Columns" label={hidden ? `Columns (${hidden} hidden)` : "Columns"} icon={<Columns3 aria-hidden />} open={open} onOpen={onOpen} className="w-96">
      {columns.length ? (
        <ul className="max-h-80 space-y-1 overflow-y-auto">
          {columns.map((column, i) => (
            <li key={column.id} className={`rounded px-1 py-1 ${focus === column.id ? "bg-accent" : ""}`}>
              {renaming?.id === column.id ? (
                <form className="space-y-1" onSubmit={rename}>
                  <div className="flex gap-2">
                    <Input autoFocus aria-label={`New name for ${column.name}`} value={renaming.name} maxLength={MAX_COLUMN_NAME} onChange={(e) => setRenaming({ id: column.id, name: e.target.value })} />
                    <Button type="submit" size="sm" disabled={!renaming.name.trim() || duplicate}>
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                      Cancel
                    </Button>
                  </div>
                  {duplicate ? (
                    <p role="alert" className="text-xs text-destructive">
                      Another column already has this name.
                    </p>
                  ) : null}
                </form>
              ) : (
                <div className="flex items-center gap-1">
                  <label className="flex min-w-0 flex-1 items-center gap-2">
                    <input ref={focus === column.id ? focused : undefined} type="checkbox" aria-label={`Show ${column.name}`} checked={!view.hidden.has(column.id)} onChange={(e) => void show(column, e.target.checked)} />
                    <span className="truncate">{column.name}</span>
                  </label>
                  {canEdit ? (
                    <>
                      <Button type="button" size="sm" variant="ghost" aria-label={`Rename ${column.name}`} onClick={() => setRenaming({ id: column.id, name: column.name })}>
                        <Pencil aria-hidden />
                      </Button>
                      <Button type="button" size="sm" variant="ghost" aria-label={`${column.frozen ? "Unfreeze" : "Freeze"} ${column.name}`} aria-pressed={Boolean(column.frozen)} onClick={() => void actions.update(column.id, { frozen: !column.frozen })}>
                        {column.frozen ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" aria-label={`Move ${column.name} left`} disabled={i === 0} onClick={() => void actions.move(column.id, columns[i - 1]!.id)}>
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button type="button" size="sm" variant="ghost" aria-label={`Move ${column.name} right`} disabled={i === columns.length - 1} onClick={() => void actions.move(column.id, columns[i + 1]!.id)}>
                        <ArrowDown aria-hidden />
                      </Button>
                      {onDelete ? (
                        <Button type="button" size="sm" variant="ghost" aria-label={`Delete ${column.name}`} onClick={() => onDelete(column)}>
                          <Trash2 aria-hidden />
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">This workbook has no columns yet.</p>
      )}
      <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
        {view.selected ? "Hiding is part of this view: save the view to keep it." : canEdit ? "Changes here are saved for everyone in the workspace." : "Hiding a column here only changes what you see."}
      </p>
    </Popover>
  );
}
