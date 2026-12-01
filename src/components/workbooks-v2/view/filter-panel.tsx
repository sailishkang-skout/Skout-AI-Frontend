"use client";

import { useState, type FormEvent } from "react";
import { Filter, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { SOURCE_FILTERS } from "@/lib/workbooks-v2-grid";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { CELL_STATES, MAX_FILTERS, describeFilter, emptyDraft, fromDraft, kindOf, operatorsFor, toDraft, type FilterDraft, type RowFilter } from "@/lib/workbooks-v2-view";
import { Popover } from "../popover";

/**
 * The rows' filters (WB2-072): by a column's value, by cells' state, or by where rows came from. Every filter applies
 * to all rows, on the server, and a row must pass all of them.
 */
export function FilterPanel({ columns, filters, onChange }: { columns: WorkbookColumn[]; filters: RowFilter[]; onChange: (filters: RowFilter[]) => void }) {
  /** Which filter is being changed, if one is. */
  const [editing, setEditing] = useState<number | null>(null);
  const edited = editing === null ? undefined : filters[editing];
  const replace = (next: RowFilter[]) => {
    setEditing(null);
    onChange(next);
  };
  return (
    <Popover name="Filters" label={filters.length ? `Filter (${filters.length})` : "Filter"} icon={<Filter aria-hidden />} className="w-96">
      <div className="space-y-3">
        {filters.length ? (
          <ul className="space-y-1" aria-label="Active filters">
            {filters.map((filter, i) => {
              const words = describeFilter(filter, columns);
              return (
                <li key={`${i}-${words}`} className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1">
                  <span className="min-w-0 break-words">{words}</span>
                  <span className="flex shrink-0">
                    <Button type="button" size="sm" variant="ghost" aria-label={`Edit filter: ${words}`} aria-pressed={editing === i} onClick={() => setEditing(i)}>
                      <Pencil aria-hidden />
                    </Button>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Remove filter: ${words}`} onClick={() => replace(filters.filter((_, at) => at !== i))}>
                      <X aria-hidden />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground">No filters. Every row is shown.</p>
        )}
        {edited ? (
          <FilterForm key={`edit-${editing}`} columns={columns} initial={toDraft(edited)} onSubmit={(filter) => replace(filters.map((f, at) => (at === editing ? filter : f)))} onCancel={() => setEditing(null)} />
        ) : filters.length < MAX_FILTERS ? (
          <FilterForm key="new" columns={columns} onSubmit={(filter) => onChange([...filters, filter])} />
        ) : (
          <p className="text-xs text-muted-foreground">At most {MAX_FILTERS} filters at a time.</p>
        )}
        {filters.length ? (
          <Button type="button" size="sm" variant="outline" onClick={() => replace([])}>
            Clear all filters
          </Button>
        ) : null}
      </div>
    </Popover>
  );
}

/** Writing a new filter, or changing the one given as `initial`. */
function FilterForm({ columns, initial, onSubmit, onCancel }: { columns: WorkbookColumn[]; initial?: FilterDraft; onSubmit: (filter: RowFilter) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState<FilterDraft>(() => initial ?? emptyDraft(columns));
  const [problem, setProblem] = useState<string | null>(null);
  const column = columns.find((c) => c.id === draft.field);
  const kind = kindOf(column);
  const operator = operatorsFor(kind).find((o) => o.op === draft.op);
  const choices = draft.field === "source" ? SOURCE_FILTERS : draft.field === "state" ? CELL_STATES : null;

  const pick = (field: string) => {
    setProblem(null);
    const next = columns.find((c) => c.id === field);
    setDraft({ field, op: next ? operatorsFor(kindOf(next))[0]!.op : "", value: "", values: [] });
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    const answer = fromDraft(draft, columns);
    if ("problem" in answer) return setProblem(answer.problem);
    onSubmit(answer.filter);
    setProblem(null);
    setDraft(emptyDraft(columns));
  };

  return (
    <form className="space-y-2 border-t pt-2" onSubmit={add} aria-label={initial ? "Change the filter" : "Add a filter"}>
      <label className="block space-y-1">
        <span className="font-medium">Filter by</span>
        <Select value={draft.field} onChange={(e) => pick(e.target.value)}>
          {columns.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          <option value="source">Row source</option>
          <option value="state">Cell state</option>
        </Select>
      </label>
      {draft.field === "state" ? (
        <label className="block space-y-1">
          <span className="font-medium">In column</span>
          <Select value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })}>
            <option value="">Any column</option>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </label>
      ) : null}
      {choices ? (
        <fieldset className="max-h-40 space-y-1 overflow-y-auto">
          <legend className="sr-only">{draft.field === "source" ? "Sources" : "Cell states"}</legend>
          {choices.map((choice) => (
            <label key={choice.value} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.values.includes(choice.value)}
                // Kept in the list's order, so the same choice is always the same request.
                onChange={(e) => setDraft({ ...draft, values: choices.map((c) => c.value as string).filter((v) => (v === choice.value ? e.target.checked : draft.values.includes(v))) })}
              />
              {choice.label}
            </label>
          ))}
        </fieldset>
      ) : (
        <>
          <label className="block space-y-1">
            <span className="font-medium">Condition</span>
            <Select value={draft.op} onChange={(e) => setDraft({ ...draft, op: e.target.value })}>
              {operatorsFor(kind).map((o) => (
                <option key={o.op} value={o.op}>
                  {o.label}
                </option>
              ))}
            </Select>
          </label>
          {operator && operator.needs !== "nothing" ? (
            <label className="block space-y-1">
              <span className="font-medium">{operator.needs === "list" ? "Values, separated by commas" : "Value"}</span>
              {kind === "checkbox" ? (
                <Select value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })}>
                  <option value="">Choose…</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </Select>
              ) : (
                <Input type={kind === "date" ? "date" : "text"} inputMode={kind === "number" && operator.needs !== "list" ? "decimal" : undefined} maxLength={1000} value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} />
              )}
            </label>
          ) : null}
        </>
      )}
      {problem ? (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          {initial ? "Save filter" : "Add filter"}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
