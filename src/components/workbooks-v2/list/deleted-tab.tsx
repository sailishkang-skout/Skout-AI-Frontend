"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { LIST_PAGE_SIZE, deletedKey, useWorkbooksV2Api, when, workbooksKey } from "@/lib/workbooks-v2";
import { Pager } from "./pager";
import { explainError } from "@/lib/workbooks-v2-errors";

/** Workbooks deleted in the last 30 days, each restorable (WB2-070). */
export function DeletedTab({ canRestore = true }: { canRestore?: boolean }) {
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const [page, setPage] = useState(1);
  const list = useQuery({ ...authQueryOptions, queryKey: deletedKey(page), queryFn: () => api.deleted(page), enabled: authReady, placeholderData: keepPreviousData, staleTime: 0 });
  const restore = useMutation({
    mutationFn: (workbookId: string) => api.restore(workbookId),
    onSuccess: () => {
      if (list.data?.data.length === 1 && page > 1) setPage(page - 1);
    },
    onSettled: () => client.invalidateQueries({ queryKey: workbooksKey }),
  });
  const items = list.data?.data;

  return (
    <div className="space-y-4">
      {restore.data ? (
        <p role="status" className="text-sm">
          Restored{" "}
          <Link href={`/enrichment/workbooks-v2/${restore.data.id}`} className="font-medium text-primary underline underline-offset-4">
            {restore.data.name}
          </Link>
          .
        </p>
      ) : null}
      {restore.error ? <Alert variant="error">{explainError(restore.error, "The workbook could not be restored.")}</Alert> : null}
      {list.isError ? (
        <Alert variant="error" onRetry={() => void list.refetch()}>
          {explainError(list.error, "Deleted workbooks could not be loaded.")}
        </Alert>
      ) : null}
      {!items ? (
        list.isError ? null : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading deleted workbooks…
          </p>
        )
      ) : !items.length ? (
        <p className="text-sm text-muted-foreground">Nothing was deleted in the last 30 days.</p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {items.map((workbook) => (
            <li key={workbook.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block break-words font-medium">{workbook.name}</span>
                <span className="text-muted-foreground">
                  {workbook.rowCount.toLocaleString("en-US")} rows · deleted {when(workbook.deletedAt)} · can be restored until {when(workbook.restorableUntil)}
                </span>
              </span>
              {canRestore ? (
              <Button type="button" size="sm" variant="outline" disabled={restore.isPending} aria-label={`Restore ${workbook.name}`} onClick={() => restore.mutate(workbook.id)}>
                Restore
              </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {list.data ? <Pager page={page} pageSize={LIST_PAGE_SIZE} total={list.data.total} busy={list.isFetching} onPage={setPage} /> : null}
    </div>
  );
}
