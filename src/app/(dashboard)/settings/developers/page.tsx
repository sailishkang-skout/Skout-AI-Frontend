"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { API_ADDON_QUERY_KEY, ApiAddonCard } from "@/components/developers/api-addon-card";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { useDeveloperApi } from "@/lib/developer-api";
import { useWorkspaceRole } from "@/lib/workspace-role";

/** Settings → Developers: the public API add-on, keys, usage and quickstart (public API PRD §7.6, Phase 7). */
export default function DevelopersSettingsPage() {
  const authReady = useAuthReady();
  const { role, isLoading: roleLoading } = useWorkspaceRole();
  const api = useDeveloperApi();

  const addon = useQuery({
    queryKey: API_ADDON_QUERY_KEY,
    queryFn: api.getAddon,
    enabled: authReady,
  });

  return (
    <PageShell width="narrow">
      <PageHeader title="Developers" description="Use Skout data from your own systems with the Skout API." />

      {addon.isLoading || roleLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : addon.isError ? (
        <Alert variant="error">{formatQueryError(addon.error, "Could not load the API add-on status.")}</Alert>
      ) : addon.data ? (
        <ApiAddonCard status={addon.data} isOwner={role === "owner"} />
      ) : null}
    </PageShell>
  );
}
