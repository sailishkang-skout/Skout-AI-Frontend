"use client";

import { ArrowUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { MAX_SORTS, type RowSort } from "@/lib/workbooks-v2-view";
import { Popover } from "../popover";

const FIELDS = [
  { value: "position", label: "Order added to the workbook" },
  { value: "createdAt", label: "Date added" },
  { value: "source", label: "Row source" },
] as const;

const keyOf = (sort: RowSort) => ("columnId" in sort ? sort.columnId : sort.field);
const sortOf = (key: string, direction: "asc" | "desc"): RowSort => {
  const field = FIELDS.find((f) => f.value === key);
  return field ? { field: field.value, direction } : { columnId: key, direction };
};

/** Up to three sorts, the first mattering most. Rows that tie keep the workbook's own order (WB2-072). */
export function SortPanel({ columns, sorts, onChange }: { columns: WorkbookColumn[]; sorts: RowSort[]; onChange: (sorts: RowSort[]) => void }) {
  const options = [...columns.map((c) => ({ value: c.id, label: c.name })), ...FIELDS];
  const unused = options.filter((o) => !sorts.some((s) => keyOf(s) === o.value));
  const change = (i: number, sort: RowSort) => onChange(sorts.map((s, at) => (at === i ? sort : s)));
  return (
    <Popover name="Sorting" label={sorts.length ? `Sort (${sorts.length})` : "Sort"} icon={<ArrowUpDown aria-hidden />} className="w-96">
      <div className="space-y-2">
        {sorts.length ? null : <p className="text-muted-foreground">Rows are in the order they were added.</p>}
        {sorts.map((sort, i) => (
          <div key={keyOf(sort)} className="flex items-center gap-2">
            <Select aria-label={`Sort ${i + 1} by`} value={keyOf(sort)} onChange={(e) => change(i, sortOf(e.target.value, sort.direction))}>
              {options
                .filter((o) => o.value === keyOf(sort) || unused.some((u) => u.value === o.value))
                .map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
            </Select>
            <Select aria-label={`Sort ${i + 1} direction`} value={sort.direction} onChange={(e) => change(i, { ...sort, direction: e.target.value as "asc" | "desc" })}>
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </Select>
            <Button type="button" size="sm" variant="ghost" aria-label={`Remove sort ${i + 1}`} onClick={() => onChange(sorts.filter((_, at) => at !== i))}>
              <X aria-hidden />
            </Button>
          </div>
        ))}
        {sorts.length < MAX_SORTS && unused.length ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onChange([...sorts, sortOf(unused[0]!.value, "asc")])}>
            Add a sort
          </Button>
        ) : null}
      </div>
    </Popover>
  );
}
