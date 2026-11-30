"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { API_ADDON_QUERY_KEY, ApiAddonCard } from "@/components/developers/api-addon-card";
import { ApiKeysCard } from "@/components/developers/api-keys-card";
import { ApiUsageCard } from "@/components/developers/api-usage-card";
import { ApiBuyCreditsCard } from "@/components/developers/api-buy-credits-card";
import { ApiQuickstartCard } from "@/components/developers/api-quickstart-card";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { useDeveloperApi } from "@/lib/developer-api";
import { useWorkspaceRole } from "@/lib/workspace-role";
import { useStepUp } from "@/hooks/use-step-up";

/** Settings → Developers: the public API add-on, keys, usage and quickstart (public API PRD §7.6, Phase 7). */
export default function DevelopersSettingsPage() {
  const authReady = useAuthReady();
  const { role, userId, isLoading: roleLoading } = useWorkspaceRole();
  // Key management is for owners and admins (KEY-12); members only see the add-on status.
  const canManageKeys = role === "owner" || role === "admin";
  const api = useDeveloperApi();
  // PAPI-082 (D7): re-authenticate before a live key is created or rotated.
  const { requireStepUp, stepUpModal } = useStepUp();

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
        <div className="space-y-6">
          <ApiAddonCard status={addon.data} role={role} currentUserId={userId} requireStepUp={requireStepUp} />
          {addon.data.enabled && canManageKeys ? (
            <>
              <ApiKeysCard addon={addon.data} currentUserId={userId} requireStepUp={requireStepUp} />
              <ApiQuickstartCard />
              <ApiUsageCard />
              <ApiBuyCreditsCard />
            </>
          ) : null}
        </div>
      ) : null}
      {stepUpModal}
    </PageShell>
  );
}
