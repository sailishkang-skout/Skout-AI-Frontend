"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, ListChecks, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError, authQueryOptions, useAuthReady } from "@/lib/api-client";
import { useWorkbookAccess } from "@/lib/workbook-access";
import { RUN_ACCESS_MESSAGE } from "@/lib/workbook-permissions";
import { columnsKey, detailKey, useWorkbooksV2Api } from "@/lib/workbooks-v2";
import { useWorkbookImportApi, type WorkbookColumn } from "@/lib/workbooks-v2-import";
import { useWorkbookRowsApi } from "@/lib/workbooks-v2-rows";
import { MAX_SELECTED_ROWS, isActive, isUnfinished, percent, type RunScope } from "@/lib/workbooks-v2-runs";
import { useDataSourcesApi } from "@/lib/workbooks-v2-settings";
import { isNarrowed } from "@/lib/workbooks-v2-view";
import { AddProspects } from "../add-prospects";
import { CellPanel } from "../cell-panel";
import { CrmImport } from "../crm-import";
import { CsvImport } from "../csv-import";
import { ExportDialog, LinkedExport } from "../export/export-dialog";
import { RunDialog, type RunChoice } from "../run/run-dialog";
import { ColumnMenu, RunMenu } from "../run/run-menu";
import { RunsPanel } from "../run/runs-panel";
import { useRuns } from "../run/use-runs";
import { ColumnSettingsPanel } from "../settings/settings-panel";
import { EmptyWorkbook } from "../start/empty-state";
import { WorkbookTour } from "../start/tour";
import { HelpLink } from "../help-link";
import { WebhookCard } from "../webhook-card";
import { WorkbookGrid, type GridContext } from "../workbook-grid";
import { AddRowsMenu, WebhookStatusButton, type RowSourcePanel } from "./add-rows-menu";
import { ImportActivity } from "./import-activity";
import { explainError } from "@/lib/workbooks-v2-errors";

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

interface ScreenProps {
  workbookId: string;
  viewId: string | null;
  onViewId: (viewId: string | null) => void;
  /** From a run's notification link: the run to show. */
  runId?: string | null;
  /** From an export's emailed link. */
  exportId?: string | null;
  onExportClosed?: () => void;
}

/** One workbook: its rows and columns, adding to them, running them and taking them out. */
export function WorkbookScreen(props: ScreenProps) {
  const { workbookId } = props;
  const api = useWorkbooksV2Api();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const { canEdit, canRun, mayEdit, mayRun, known } = useWorkbookAccess();
  const detail = useQuery({ ...authQueryOptions, queryKey: detailKey(workbookId), queryFn: () => api.get(workbookId), enabled: authReady, staleTime: 0 });

  if (detail.isError && !detail.data) {
    const missing = detail.error instanceof ApiError && detail.error.status === 404;
    return (
      <div className="space-y-4">
        {back}
        {missing ? (
          <Alert variant="warning">This workbook isn’t here. It may have been deleted, or belong to another workspace. Go back to all workbooks, or look in “Recently deleted”.</Alert>
        ) : (
          <Alert variant="error" onRetry={() => void client.resetQueries({ queryKey: detailKey(workbookId) })}>
            {explainError(detail.error, "This workbook could not be loaded.")}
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
  // Another workbook starts with nothing open.
  return <Workbook key={workbookId} {...props} workbook={{ id: detail.data.id, name: detail.data.name }} canEdit={canEdit} canRun={canRun} mayEdit={mayEdit} mayRun={mayRun} />;
}

function Workbook({ workbook, viewId, onViewId, runId, exportId, onExportClosed, canEdit, canRun, mayEdit, mayRun }: ScreenProps & { workbook: { id: string; name: string }; canEdit: boolean; canRun: boolean; mayEdit: boolean; mayRun: boolean }) {
  const authReady = useAuthReady();
  const rowsApi = useWorkbookRowsApi();
  const sources = useDataSourcesApi();
  const runs = useRuns(workbook.id);
  const [source, setSource] = useState<RowSourcePanel | null>(null);
  const [runsOpen, setRunsOpen] = useState(Boolean(runId));
  const [running, setRunning] = useState<{ column: WorkbookColumn; choice: RunChoice } | null>(null);
  const [menu, setMenu] = useState<{ column: WorkbookColumn; selection: GridContext } | null>(null);
  const [settings, setSettings] = useState<string | null>(null);
  const [exporting, setExporting] = useState<GridContext | null>(null);
  const [linked, setLinked] = useState(exportId ?? null);
  // An export notification clicked while this workbook is already open only changes the address.
  useEffect(() => {
    if (exportId) setLinked(exportId);
  }, [exportId]);
  const [problem, setProblem] = useState<string | null>(null);
  /** The grid's latest state, for actions opened from a column's heading. */
  const [grid] = useState<{ current: GridContext | null }>({ current: null });
  // The same columns the grid reads.
  const columnsApi = useWorkbookImportApi();
  const columns = useQuery({ ...authQueryOptions, queryKey: columnsKey(workbook.id), queryFn: () => columnsApi.columns(workbook.id), enabled: authReady }).data;

  // Own providers' names, for saying where a value came from.
  const ownKeys = useQuery({ ...authQueryOptions, queryKey: ["workbooks-v2", "data-sources"], queryFn: () => sources.ownKeys(), enabled: authReady });
  const providerNames = Object.fromEntries(Object.values(ownKeys.data ?? {}).flatMap((list) => list.map((s) => [s.provider, s.name])));

  /** The ids of the ticked rows; every shown row's, read from the API, when all are ticked under a filter. */
  const selectedIds = async (context: GridContext): Promise<number[] | string> => {
    const tooMany = `Run at most ${MAX_SELECTED_ROWS.toLocaleString("en-US")} ticked rows. Tick fewer, or choose “All rows”.`;
    if (context.selection.rowIds) return context.selection.rowIds.length > MAX_SELECTED_ROWS ? tooMany : context.selection.rowIds;
    if (context.selection.count > MAX_SELECTED_ROWS) return tooMany;
    const ids: number[] = [];
    while (ids.length < context.selection.count) {
      const page = await rowsApi.query(workbook.id, context.query, ids.length, 500);
      if (!page.data.length) break;
      ids.push(...page.data.map((r) => r.id));
    }
    return ids;
  };

  const run = async (column: WorkbookColumn, scope: RunScope, context: GridContext | null, only?: number[]) => {
    setProblem(null);
    setMenu(null);
    let chosen = scope;
    let rowIds: number[] | null = only ?? null;
    if (!only && context?.selection.count) {
      // Every row of the workbook ticked is simply every row.
      if (context.selection.rowIds === null && !isNarrowed(context.query)) {
        if (scope === "selected") chosen = "all";
      } else if (scope === "selected" || context.selection.rowIds !== null) {
        // Every shown row ticked under a filter is read from the API only when those rows are what was asked for.
        try {
          const ids = await selectedIds(context);
          if (typeof ids === "string") {
            if (scope === "selected") return setProblem(ids);
          } else rowIds = ids.length ? ids : null;
        } catch (error) {
          if (scope === "selected") return setProblem(explainError(error, "The ticked rows could not be read."));
        }
      }
    }
    setRunning({ column, choice: { columnId: column.id, scope: chosen, rowIds } });
  };

  const columnStatus = Object.fromEntries(
    // Newest first, so the first unfinished run of a column is the one that counts.
    [...(runs.runs ?? [])]
      .filter(isUnfinished)
      .reverse()
      .map((r) => [r.columnId, r.status === "paused" ? "paused" : r.status === "queued" ? "queued" : `running ${percent(r)}%`])
  );
  const activeRuns = runs.runs?.filter(isActive).length ?? 0;

  const actions = (context: GridContext) => {
    grid.current = context;
    return (
      <>
        {canEdit ? (
          <span data-tour="add-rows">
            <AddRowsMenu onChoose={setSource} onPaste={context.pasteRows} />
          </span>
        ) : (
          <WebhookStatusButton onClick={() => setSource("webhook")} />
        )}
        {canRun ? (
          <span data-tour="run">
            <RunMenu columns={context.columns} selected={context.selection.count} onRun={(column, scope) => void run(column, scope, context)} onSettings={(column) => setSettings(column.id)} />
          </span>
        ) : null}
        <Button type="button" size="sm" variant="outline" aria-expanded={runsOpen} onClick={() => setRunsOpen((v) => !v)}>
          <ListChecks aria-hidden />
          {activeRuns ? `Runs (${activeRuns} running)` : "Runs"}
        </Button>
        <span data-tour="export">
          <Button type="button" size="sm" variant="outline" disabled={!mayEdit || !context.columns.length || !context.counts.all} title={mayEdit ? undefined : "Exporting needs permission to edit workbooks."} onClick={() => setExporting(context)}>
            <Download aria-hidden />
            Export
          </Button>
        </span>
        <HelpLink />
      </>
    );
  };

  const settingsColumn = settings ? columns?.find((c) => c.id === settings) : undefined;
  const runningColumn = running ? (columns?.find((c) => c.id === running.column.id) ?? running.column) : null;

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
      {!mayRun ? <Alert variant="default">{RUN_ACCESS_MESSAGE}</Alert> : null}
      {linked ? (
        <LinkedExport
          key={linked}
          workbook={workbook}
          exportId={linked}
          onClose={() => {
            setLinked(null);
            // Out of the address too, so that the same notification can open it again.
            onExportClosed?.();
          }}
        />
      ) : null}
      {source ? (
        <section aria-label={PANELS[source]} className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{PANELS[source]}</h2>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSource(null)}>
              <X aria-hidden />
              Close panel
            </Button>
          </div>
          {source === "csv" ? <CsvImport workbook={workbook} canEdit={canEdit} /> : null}
          {source === "webhook" ? <WebhookCard workbook={workbook} canEdit={canEdit} /> : null}
          {canEdit && source === "crm" ? <CrmImport workbook={workbook} startOpen /> : null}
          {canEdit && (source === "lists" || source === "apollo" || source === "google_sheets") ? <AddProspects key={source} workbook={workbook} startKind={source === "lists" ? "list" : source} /> : null}
        </section>
      ) : null}
      {runsOpen ? <RunsPanel runs={runs} columns={columns ?? []} canRun={canRun} highlight={runId} onClose={() => setRunsOpen(false)} /> : null}
      {problem ? <Alert variant="warning">{problem}</Alert> : null}
      <ImportActivity workbookId={workbook.id} />
      <WorkbookGrid
        workbook={workbook}
        canEdit={canEdit}
        viewId={viewId}
        onViewId={onViewId}
        columnStatus={columnStatus}
        actions={actions}
        empty={(context) => <EmptyWorkbook onCsv={() => setSource("csv")} onList={() => setSource("lists")} onPaste={context.pasteRows} />}
        onColumnMenu={(column) => {
          // A column that can't be run has only arranging to offer, which the columns panel does.
          if (column.type === "input" || column.type === "formula" || !grid.current) return false;
          setMenu({ column, selection: grid.current });
          return true;
        }}
        cellDetails={({ row, rowNumber, column, close }) => (
          <CellPanel
            row={row}
            rowNumber={rowNumber}
            column={column}
            providerNames={providerNames}
            canRun={canRun}
            retrying={Boolean(runs.runs?.some((r) => r.columnId === column.id && isUnfinished(r)))}
            onRetry={() => void run(column, "selected", null, [row.id])}
            onClose={close}
          />
        )}
      />
      {menu ? (
        <ColumnMenu
          column={menu.column}
          selected={menu.selection.selection.count}
          canRun={canRun}
          onRun={(scope) => void run(menu.column, scope, menu.selection)}
          onSettings={() => {
            setSettings(menu.column.id);
            setMenu(null);
          }}
          onArrange={() => {
            setMenu(null);
            menu.selection.arrange(menu.column.id);
          }}
          onClose={() => setMenu(null)}
        />
      ) : null}
      {canRun && running && runningColumn ? (
        <RunDialog
          workbookId={workbook.id}
          column={runningColumn}
          initial={running.choice}
          onStarted={(started) => {
            runs.put(started);
            runs.retry();
            setRunning(null);
            setRunsOpen(true);
          }}
          onClose={() => setRunning(null)}
        />
      ) : null}
      {settingsColumn ? <ColumnSettingsPanel workbookId={workbook.id} column={settingsColumn} columns={columns!} canEdit={canEdit} onClose={() => setSettings(null)} /> : null}
      {exporting ? (
        <ExportDialog workbook={workbook} columns={exporting.columns} hidden={exporting.hidden} query={exporting.query} counts={exporting.counts} selection={exporting.selection} onClose={() => setExporting(null)} />
      ) : null}
      {canEdit ? <WorkbookTour /> : null}
    </>
  );
}
