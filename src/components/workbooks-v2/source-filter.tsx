"use client";

import { useId, useState } from "react";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SOURCE_FILTERS, type RowSource } from "@/lib/workbooks-v2-grid";

/** Shows only the rows that came from the chosen places (WB2-028). Choosing nothing shows every row. */
export function SourceFilter({ chosen, onChange }: { chosen: RowSource[]; onChange: (sources: RowSource[]) => void }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  // Kept in the list's order, so the same choice is always the same request.
  const toggle = (value: RowSource, on: boolean) => onChange(SOURCE_FILTERS.map((s) => s.value).filter((v) => (v === value ? on : chosen.includes(v))));

  return (
    <div className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)}>
        <Filter aria-hidden />
        {chosen.length ? `Source (${chosen.length})` : "Source"}
      </Button>
      {open ? (
        <div id={panel} className="absolute right-0 z-20 mt-1 w-56 rounded-md border border-border bg-background p-3 shadow-md">
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-xs font-medium text-muted-foreground">Show rows from</legend>
            {SOURCE_FILTERS.map((source) => (
              <label key={source.value} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={chosen.includes(source.value)} onChange={(e) => toggle(source.value, e.target.checked)} />
                {source.label}
              </label>
            ))}
          </fieldset>
          <div className="mt-3 flex justify-between gap-2">
            <Button type="button" size="sm" variant="outline" disabled={!chosen.length} onClick={() => onChange([])}>
              Clear
            </Button>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
