"use client";

import { Select } from "@/components/ui/select";
import { refKey, refOf, type ColumnRef } from "@/lib/workbooks-v2-columns";
import { useColumnForm } from "./column-form";

/** Choosing a column (or one of its fields) to read. People see names; what is saved is the column's id. */
export function ColumnSelect({ label, value, onChange, empty = "Choose a column…" }: { label: string; value: ColumnRef | undefined; onChange: (ref: ColumnRef | undefined) => void; empty?: string }) {
  const { options } = useColumnForm();
  return (
    <label className="block space-y-1">
      <span className="font-medium">{label}</span>
      <Select value={refKey(value)} onChange={(e) => onChange(refOf(options, e.target.value))}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

/** Choosing several columns, kept in the order they are ticked. */
export function ColumnChecklist({ legend, value, onChange }: { legend: string; value: ColumnRef[]; onChange: (refs: ColumnRef[]) => void }) {
  const { options } = useColumnForm();
  return (
    <fieldset className="space-y-1">
      <legend className="font-medium">{legend}</legend>
      <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
        {options.map((o) => {
          const on = value.some((v) => refKey(v) === o.key);
          return (
            <label key={o.key} className="flex items-center gap-2">
              <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((v) => refKey(v) !== o.key) : [...value, refOf(options, o.key)!])} />
              {o.label}
            </label>
          );
        })}
        {options.length ? null : <p className="text-muted-foreground">There are no columns to choose yet.</p>}
      </div>
    </fieldset>
  );
}
