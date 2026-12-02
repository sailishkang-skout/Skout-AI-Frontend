"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutTemplate, Plus } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { LIST_PAGE_SIZE, lastRunText, listKey, personName, useWorkbooksV2Api, when, workbooksKey, type WorkbookSummary } from "@/lib/workbooks-v2";
import { TemplateDialog } from "../start/template-dialog";
import { Pager } from "./pager";
import { DeleteDialog, DuplicateDialog, NameDialog } from "./workbook-dialogs";
import { explainError } from "@/lib/workbooks-v2-errors";
import { useEditHint } from "@/lib/workbook-access";

type Asking = { what: "create" | "template" } | { what: "rename" | "duplicate" | "delete"; workbook: WorkbookSummary } | null;

/** The workspace's workbooks, a page at a time, and what can be done with each (WB2-070). */
export function ActiveTab({ canEdit, onOpen }: { canEdit: boolean; onOpen: (workbookId: string) => void }) {
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState<Asking>(null);
  const [done, setDone] = useState<string | null>(null);
  const list = useQuery({ ...authQueryOptions, queryKey: listKey(page), queryFn: () => api.list(page), enabled: authReady, placeholderData: keepPreviousData, staleTime: 0 });
  const refresh = () => client.invalidateQueries({ queryKey: workbooksKey });

  const items = list.data?.data;
  const editHint = useEditHint("Someone with edit access can create one.");
  const create = canEdit ? (
    <span className="flex flex-wrap justify-center gap-2">
      <Button type="button" variant="outline" onClick={() => setAsking({ what: "template" })}>
        <LayoutTemplate aria-hidden />
        Start from a template
      </Button>
      <Button type="button" onClick={() => setAsking({ what: "create" })}>
        <Plus aria-hidden />
        New workbook
      </Button>
    </span>
  ) : null;

  return (
    <div className="space-y-4">
      {items?.length ? <div className="flex justify-end">{create}</div> : null}
      {done ? (
        <p role="status" className="text-sm text-muted-foreground">
          {done}
        </p>
      ) : null}
      {list.isError ? (
        <Alert variant="error" onRetry={() => void list.refetch()}>
          {explainError(list.error, "Your workbooks could not be loaded.")}
        </Alert>
      ) : null}
      {!items ? (
        list.isError ? null : (
          <p role="status" className="text-sm text-muted-foreground">
            Loading your workbooks…
          </p>
        )
      ) : !items.length && page === 1 ? (
        <div className="space-y-3 rounded-lg border border-dashed border-border px-6 py-10 text-center text-sm">
          <p className="font-medium">No workbooks yet.</p>
          <p className="text-muted-foreground">{canEdit ? "Create one, then add rows and columns." : editHint}</p>
          {create}
        </div>
      ) : (
        // `relative` keeps the visually hidden labels inside the scrolling box, not stretching the page.
        <div className="relative overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Workbooks</caption>
            <thead className="bg-muted">
              <tr>
                {["Name", "Rows", "Columns", "Last run", "Created by", "Last edited"].map((heading) => (
                  <th key={heading} scope="col" className="px-3 py-2 font-medium">
                    {heading}
                  </th>
                ))}
                {canEdit ? (
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {items.map((workbook) => (
                <tr key={workbook.id} className="border-t">
                  <th scope="row" className="max-w-64 px-3 py-2 font-medium">
                    <Link href={`/enrichment/workbooks-v2/${workbook.id}`} className="break-words text-primary underline-offset-4 hover:underline">
                      {workbook.name}
                    </Link>
                  </th>
                  <td className="px-3 py-2 tabular-nums">{workbook.rowCount.toLocaleString("en-US")}</td>
                  <td className="px-3 py-2 tabular-nums">{workbook.columnCount}</td>
                  <td className="px-3 py-2">{lastRunText(workbook.lastRun)}</td>
                  <td className="px-3 py-2">{personName(workbook.createdBy)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{when(workbook.updatedAt)}</td>
                  {canEdit ? (
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {(["rename", "duplicate", "delete"] as const).map((what) => (
                        <Button key={what} type="button" size="sm" variant="ghost" aria-label={`${what[0]!.toUpperCase()}${what.slice(1)} ${workbook.name}`} onClick={() => setAsking({ what, workbook })}>
                          {what[0]!.toUpperCase() + what.slice(1)}
                        </Button>
                      ))}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data ? <Pager page={page} pageSize={LIST_PAGE_SIZE} total={list.data.total} busy={list.isFetching} onPage={setPage} /> : null}

      {canEdit && asking?.what === "template" ? (
        <TemplateDialog
          onClose={() => setAsking(null)}
          onCreated={(workbookId) => {
            setAsking(null);
            void refresh();
            onOpen(workbookId);
          }}
        />
      ) : null}
      {canEdit && asking?.what === "create" ? (
        <NameDialog
          title="New workbook"
          confirm="Create workbook"
          onClose={() => setAsking(null)}
          onConfirm={async (name, key) => {
            const made = await api.create(name, key);
            void refresh();
            onOpen(made.id);
          }}
        />
      ) : null}
      {canEdit && asking?.what === "rename" ? (
        <NameDialog
          title="Rename workbook"
          confirm="Rename"
          initial={asking.workbook.name}
          onClose={() => setAsking(null)}
          onConfirm={async (name) => {
            await api.rename(asking.workbook.id, name);
            await refresh();
          }}
        />
      ) : null}
      {canEdit && asking?.what === "duplicate" ? (
        <DuplicateDialog
          name={asking.workbook.name}
          onClose={() => setAsking(null)}
          onConfirm={async (includeRows, key) => {
            const made = await api.duplicate(asking.workbook.id, includeRows, key);
            setPage(1);
            await refresh();
            setDone(`Created “${made.name}”.`);
          }}
        />
      ) : null}
      {canEdit && asking?.what === "delete" ? (
        <DeleteDialog
          name={asking.workbook.name}
          onClose={() => setAsking(null)}
          onConfirm={async () => {
            await api.remove(asking.workbook.id);
            // The last one on a page leaves that page empty.
            if (items?.length === 1 && page > 1) setPage(page - 1);
            await refresh();
            setDone(`Deleted “${asking.workbook.name}”. It can be restored from “Recently deleted” for 30 days.`);
          }}
        />
      ) : null}
    </div>
  );
}
