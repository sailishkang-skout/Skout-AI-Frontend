"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError, authQueryOptions, formatQueryError, useAuthReady } from "@/lib/api-client";
import { RUN_ACCESS_MESSAGE, useWorkbookPermissions } from "@/lib/workbook-permissions";
import { detailKey, useWorkbooksV2Api } from "@/lib/workbooks-v2";
import { AddProspects } from "../add-prospects";
import { CrmImport } from "../crm-import";
import { CsvImport } from "../csv-import";
import { WebhookCard } from "../webhook-card";
import { WorkbookGrid } from "../workbook-grid";
import { AddRowsMenu, WebhookStatusButton, type RowSourcePanel } from "./add-rows-menu";
import { ImportActivity } from "./import-activity";

const back = (
  <Link href="/enrichment/workbooks-v2" className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
    <ArrowLeft className="h-4 w-4" aria-hidden />
    All workbooks
  </Link>
);

const PANELS: Record<RowSourcePanel, string> = {
  csv: "Add rows from a CSV file",
  lists: "Add rows from lists",
  crm: "Add rows from HubSpot",
  apollo: "Add rows from Apollo",
  google_sheets: "Add rows from Google Sheets",
  webhook: "Inbound webhook",
};

/** One workbook: its rows and columns, and the ways of adding to them. */
export function WorkbookScreen({ workbookId, viewId, onViewId }: { workbookId: string; viewId: string | null; onViewId: (viewId: string | null) => void }) {
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const { canEdit, canRun, known } = useWorkbookPermissions();
  const [panel, setPanel] = useState<{ workbookId: string; source: RowSourcePanel } | null>(null);
  const detail = useQuery({ ...authQueryOptions, queryKey: detailKey(workbookId), queryFn: () => api.get(workbookId), enabled: authReady, staleTime: 0 });

  if (detail.isError && !detail.data) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <div className="space-y-4">
        {back}
        {missing ? (
          <Alert variant="warning">This workbook isn’t here. It may have been deleted, or belong to another workspace.</Alert>
        ) : (
          <Alert variant="error" onRetry={() => void client.resetQueries({ queryKey: detailKey(workbookId) })}>
            {formatQueryError(detail.error, "This workbook could not be loaded.")}
          </Alert>
        )}
      </div>
    );
  }
  if (!detail.data || !known) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading the workbook…
      </p>
    );
  }

  const workbook = { id: detail.data.id, name: detail.data.name };
  const source = panel?.workbookId === workbookId ? panel.source : null;
  const choose = (next: RowSourcePanel) => setPanel({ workbookId, source: next });

  return (
    <>
      <div className="space-y-2">
        {back}
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-2">
              {workbook.name} <Badge tone="info">Beta</Badge>
            </span>
          }
        />
      </div>
      {!canRun ? <Alert variant="default">{RUN_ACCESS_MESSAGE}</Alert> : null}
      {source ? (
        <section aria-label={PANELS[source]} className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{PANELS[source]}</h2>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPanel(null)}>
              <X aria-hidden />
              Close panel
            </Button>
          </div>
          {source === "csv" ? <CsvImport key={workbook.id} workbook={workbook} canEdit={canEdit} /> : null}
          {source === "webhook" ? <WebhookCard key={workbook.id} workbook={workbook} canEdit={canEdit} /> : null}
          {canEdit && source === "crm" ? <CrmImport key={workbook.id} workbook={workbook} startOpen /> : null}
          {canEdit && (source === "lists" || source === "apollo" || source === "google_sheets") ? (
            <AddProspects key={`${workbook.id}-${source}`} workbook={workbook} startKind={source === "lists" ? "list" : source} />
          ) : null}
        </section>
      ) : null}
      <ImportActivity key={`imports-${workbook.id}`} workbookId={workbook.id} />
      <WorkbookGrid
        workbook={workbook}
        canEdit={canEdit}
        viewId={viewId}
        onViewId={onViewId}
        actions={({ pasteRows }) => (canEdit ? <AddRowsMenu onChoose={choose} onPaste={pasteRows} /> : <WebhookStatusButton onClick={() => choose("webhook")} />)}
      />
    </>
  );
}
