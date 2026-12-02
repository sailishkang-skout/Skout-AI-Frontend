"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared pager. Pages are zero-based. Renders nothing when everything fits on one page. */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  disabled,
  className,
  label = "results",
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  className?: string;
  /** Plural noun for the count, e.g. "contacts". */
  label?: string;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  // Deleting the last row of the last page leaves an empty page behind; step back to a real one.
  useEffect(() => {
    if (total > 0 && page > pageCount - 1) onPageChange(pageCount - 1);
  }, [page, pageCount, total, onPageChange]);

  if (total <= pageSize) return null;
  const from = page * pageSize + 1;
  const to = Math.min((page + 1) * pageSize, total);
  return (
    <nav aria-label="Pagination" className={cn("flex flex-wrap items-center justify-between gap-3 pt-2", className)}>
      <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()} {label}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled || page === 0} onClick={() => onPageChange(page - 1)}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Previous
        </Button>
        <span className="px-1 text-sm tabular-nums text-muted-foreground">
          {page + 1} / {pageCount}
        </span>
        <Button type="button" size="sm" variant="outline" disabled={disabled || page >= pageCount - 1} onClick={() => onPageChange(page + 1)}>
          Next
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

/** Pages a list that is already loaded. Goes back to the first page when `resetKey` changes. */
export function useClientPage<T>(rows: readonly T[], pageSize: number, resetKey?: unknown) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [resetKey]);
  const pageRows = useMemo(() => rows.slice(page * pageSize, (page + 1) * pageSize), [rows, page, pageSize]);
  return { page, setPage, pageRows, pageSize, total: rows.length };
}
