"use client";

import { useCallback, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { HelpLink } from "@/components/workbooks-v2/help-link";
import { WorkbookList } from "@/components/workbooks-v2/list/workbook-list";
import { RunsUnavailableNotice } from "@/components/workbooks-v2/runs-unavailable-notice";
import { UnsavedChangesNotice } from "@/components/workbooks-v2/unsaved-changes-notice";
import { useWorkbookAccess } from "@/lib/workbook-access";
import { RUN_ACCESS_MESSAGE } from "@/lib/workbook-permissions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Workbooks V2 (WB2-002, WB2-070). Reachable only when the workspace has the WORKBOOKS_V2 switch on: AccessGate (in
 * the dashboard shell) shows "not on your plan" otherwise, and the API refuses /workbooks-v2 for workspaces without it.
 */
export default function WorkbooksV2Page() {
  const { canEdit, mayEdit, mayRun, known } = useWorkbookAccess();
  const router = useRouter();
  // Run notifications link here with ?workbook=…
  const search = useSearchParams();
  const linked = search.get("workbook");
  const run = search.get("run");
  const target = linked && UUID.test(linked) ? linked : null;
  const open = useCallback((workbookId: string) => router.push(`/enrichment/workbooks-v2/${workbookId}`), [router]);
  useEffect(() => {
    if (target) router.replace(`/enrichment/workbooks-v2/${target}${run && UUID.test(run) ? `?run=${run}` : ""}`);
  }, [target, run, router]);

  return (
    <PageShell>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            Workbooks V2 <Badge tone="info">Beta</Badge>
          </span>
        }
        description="Live spreadsheets for building and enriching lists, one column at a time."
        actions={<HelpLink />}
      />
      {known && !mayRun ? <Alert variant="default">{RUN_ACCESS_MESSAGE}</Alert> : null}
      <RunsUnavailableNotice />
      <UnsavedChangesNotice />
      {known && !target ? <WorkbookList canEdit={canEdit} mayEdit={mayEdit} onOpen={open} initialTab={search.get("tab") === "archived" ? "archived" : "active"} /> : null}
    </PageShell>
  );
}
