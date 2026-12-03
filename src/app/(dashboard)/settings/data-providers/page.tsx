"use client";

import { useQuery } from "@tanstack/react-query";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { ProviderCard } from "@/components/settings/provider-card";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthReady } from "@/lib/api-client";
import { useIntegrationsApi } from "@/lib/integrations";
import { useWorkspaceRole } from "@/lib/workspace-role";
import { explainError } from "@/lib/workbooks-v2-errors";

/** Settings → Data providers (WB2-043): the workspace's own enrichment provider keys. */
export default function DataProvidersSettingsPage() {
  const authReady = useAuthReady();
  const api = useIntegrationsApi();
  const { hasPermission, permissions, isLoading: rolePending } = useWorkspaceRole();
  const integrations = useQuery({ queryKey: ["integrations"], queryFn: api.list, enabled: authReady });
  const providers = integrations.data?.data.filter((i) => i.category === "enrichment") ?? [];
  // A hint only: the API refuses anyone without it.
  const canManage = hasPermission("workspace:manage");

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Data providers"
        description="Connect your own provider API keys. A value found with your key is charged at your own-key price, which can be lower than Skout’s. Keys are stored encrypted and never shown again."
      />
      <DemoBanner />
      {!rolePending && permissions.size > 0 && !canManage ? (
        <Alert variant="default">Only workspace owners and admins can connect, test or remove keys. Ask one of them.</Alert>
      ) : null}
      {integrations.error && (
        <Alert variant="error" title="Couldn't load data providers" onRetry={() => integrations.refetch()}>
          {explainError(integrations.error, "Your data providers could not be loaded.")}
        </Alert>
      )}
      {integrations.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      )}
      <div className="space-y-4">
        {providers.map((item) => (
          <ProviderCard key={item.provider} item={item} canManage={canManage} />
        ))}
      </div>
    </PageShell>
  );
}
