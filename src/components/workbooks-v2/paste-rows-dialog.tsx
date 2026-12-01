"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { parseClipboard } from "@/lib/workbooks-v2-clipboard";
import { tooLarge, type GridColumnInfo } from "@/lib/workbooks-v2-grid";

const n = (value: number) => value.toLocaleString("en-US");

/** "Paste or type" under Add rows (WB2-073): values laid into columns from a chosen one, always as new rows. */
export function PasteRowsDialog({ columns, onAdd, onClose }: { columns: GridColumnInfo[]; onAdd: (columnIds: string[], values: string[][]) => void; onClose: () => void }) {
  const editable = columns.filter((c) => c.editable);
  const [first, setFirst] = useState(editable[0]?.id ?? "");
  const [text, setText] = useState("");
  const start = editable.findIndex((c) => c.id === first);
  const block = text.trim() ? parseClipboard(text) : [];
  const width = block.reduce((most, line) => Math.max(most, line.length), 0);
  const into = editable.slice(start, start + width);
  const problem = !block.length ? null : (tooLarge(block) ?? (width > editable.length - start ? `This has ${width} columns, but only ${editable.length - start} can be filled from “${editable[start]?.name}”.` : null));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!block.length || problem) return;
    onAdd(
      into.map((c) => c.id),
      block.map((line) => into.map((_, i) => line[i] ?? ""))
    );
  };

  return (
    <Dialog open onClose={onClose} title="Paste or type rows" className="max-w-lg">
      {editable.length ? (
        <form className="space-y-4 text-sm" onSubmit={submit}>
          <label className="block space-y-1">
            <span className="font-medium">Start at column</span>
            <Select value={first} onChange={(e) => setFirst(e.target.value)}>
              {editable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="block space-y-1">
            <span className="font-medium">Rows</span>
            <textarea autoFocus rows={7} className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
            <span className="block text-muted-foreground">One row on each line. Separate columns with a tab, as copied from a spreadsheet.</span>
          </label>
          {problem ? <Alert variant="error">{problem}</Alert> : null}
          {block.length && !problem ? (
            <p role="status">
              {n(block.length)} row{block.length === 1 ? "" : "s"} into {into.map((c) => `“${c.name}”`).join(", ")}. Values that don’t fit a column are kept and flagged.
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={!block.length || Boolean(problem)}>
              Add rows
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Alert variant="warning">This workbook has no input column to type into. Add one first, or paste into the empty grid to make columns.</Alert>
      )}
    </Dialog>
  );
}
