"use client";

import { useCallback } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { WorkbookScreen } from "@/components/workbooks-v2/screen/workbook-screen";

/** One Workbooks V2 workbook. The chosen saved view is part of the address, so a reload keeps it. */
export default function WorkbookPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const viewId = useSearchParams().get("view");
  const onViewId = useCallback((next: string | null) => router.replace(`/enrichment/workbooks-v2/${id}${next ? `?view=${encodeURIComponent(next)}` : ""}`, { scroll: false }), [router, id]);
  return (
    <PageShell>
      <WorkbookScreen workbookId={id} viewId={viewId} onViewId={onViewId} />
    </PageShell>
  );
}
