"use client";

import { X } from "lucide-react";
import { timeAgoShort } from "@/lib/signals";

/** One row of GET /api/v1/search/recent, plus the label the page worked out for it. */
export type RecentSearchView = {
  id: string;
  /** The API filters exactly as stored. They are sent back verbatim on a re-run. */
  filters: Record<string, unknown>;
  queryText: string | null;
  resultTotal: number;
  lastRunAt: string;
  rerunQuery: string | null;
  freeRerunUntil: string | null;
  label: string;
};

/** Free only while the window is open, and never for a row that still carries free text. */
export function isFreeRerun(item: Pick<RecentSearchView, "freeRerunUntil" | "rerunQuery">, now = Date.now()): boolean {
  return item.rerunQuery == null && item.freeRerunUntil != null && new Date(item.freeRerunUntil).getTime() > now;
}

export function RecentSearches({
  items,
  onRun,
  onRemove,
}: {
  items: RecentSearchView[];
  onRun: (item: RecentSearchView) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-6" data-testid="recent-searches">
      <h2 className="font-serif text-2xl leading-tight tracking-[-0.01em]">Recent searches</h2>
      <ul className="mt-4 divide-y divide-border">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 py-2">
            <button
              type="button"
              onClick={() => onRun(item)}
              className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1 text-left hover:bg-muted"
            >
              <span className="min-w-0 truncate text-sm font-medium">{item.label}</span>
              <span className="text-xs text-muted-foreground">
                {item.resultTotal} results · {timeAgoShort(item.lastRunAt)}
              </span>
              {isFreeRerun(item) && (
                <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Free re-run
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label={`Remove recent search ${item.label}`}
              onClick={() => onRemove(item.id)}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
