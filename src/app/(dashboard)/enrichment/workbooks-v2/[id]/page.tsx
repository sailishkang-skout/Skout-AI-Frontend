"use client";

import { useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { RunsUnavailableNotice } from "@/components/workbooks-v2/runs-unavailable-notice";
import { WorkbookScreen } from "@/components/workbooks-v2/screen/workbook-screen";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Only an id is ever put into a request. */
const asId = (value: string | null) => (value && UUID.test(value) ? value : null);

/** One Workbooks V2 workbook. The chosen saved view is part of the address, so a reload keeps it. */
export default function WorkbookPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const viewId = search.get("view");
  const onViewId = useCallback((next: string | null) => router.replace(`/enrichment/workbooks-v2/${id}${next ? `?view=${encodeURIComponent(next)}` : ""}`, { scroll: false }), [router, id]);
  const onExportClosed = useCallback(() => {
    const rest = new URLSearchParams(search.toString());
    rest.delete("export");
    router.replace(`/enrichment/workbooks-v2/${id}${rest.size ? `?${rest}` : ""}`, { scroll: false });
  }, [router, id, search]);
  return (
    <PageShell>
      <RunsUnavailableNotice />
      <WorkbookScreen workbookId={id} viewId={viewId} onViewId={onViewId} runId={asId(search.get("run"))} exportId={asId(search.get("export"))} onExportClosed={onExportClosed} />
    </PageShell>
  );
}
