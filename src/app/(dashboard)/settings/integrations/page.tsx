"use client";

import { useQuery } from "@tanstack/react-query";
import { Calendar } from "lucide-react";
import Link from "next/link";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { GuideLink } from "@/components/guides/guide-link";
import { GoogleSheetsCard } from "@/components/settings/google-sheets-card";
import { useGoogleCalendarApi } from "@/lib/google-calendar";
import { ProviderCard } from "@/components/settings/provider-card";
import { useIntegrationsApi } from "@/lib/integrations";

function GoogleCalendarCard() {
  const authReady = useAuthReady();
  const calendarApi = useGoogleCalendarApi();

  const status = useQuery({
    queryKey: ["calendar", "connection"],
    queryFn: calendarApi.getStatus,
    enabled: authReady,
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base sm:text-lg">Google Calendar</CardTitle>
            <CardDescription>
              Schedule meetings with a real Meet link and invite attendees directly from Skout.
            </CardDescription>
          </div>
          {status.isLoading ? null : status.data?.connected ? (
            <Badge tone="success">Connected</Badge>
          ) : (
            <Badge tone="muted">Not connected</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {status.isLoading ? (
          <Skeleton className="h-10 w-full rounded-md" />
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="h-4 w-4" />
              {status.data?.connected ? status.data.connectedEmail : "Each teammate connects their own calendar"}
            </div>
            <Link href="/settings/calendar">
              <Button variant={status.data?.connected ? "outline" : "default"} size="sm">
                {status.data?.connected ? "Manage" : "Connect"}
              </Button>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function IntegrationsSettingsPage() {
  const authReady = useAuthReady();
  const api = useIntegrationsApi();

  const integrations = useQuery({
    queryKey: ["integrations"],
    queryFn: api.list,
    enabled: authReady,
  });

  const messaging = integrations.data?.data.filter((i) => i.category === "messaging") ?? [];
  const gtmImport = integrations.data?.data.filter((i) => i.category === "gtm_import") ?? [];

  return (
    <PageShell width="narrow">
      <PageHeader
        title="Integrations"
        description="Connect Unipile for LinkedIn/WhatsApp outreach, your calendar and Google Sheets, and import from other tools."
        actions={<GuideLink slug="integrations" label="Integrations guide" />}
      />

      <DemoBanner />

      {integrations.error && (
        <Alert
          variant="error"
          title="Couldn't load integrations"
          onRetry={() => integrations.refetch()}
        >
          {formatQueryError(integrations.error, "Please try again.")}
        </Alert>
      )}

      {integrations.isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      )}

      <GoogleCalendarCard />
      <GoogleSheetsCard />

      {messaging.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Messaging</h2>
          <div className="space-y-4">
            {messaging.map((item) => (
              <ProviderCard key={item.provider} item={item} />
            ))}
          </div>
        </div>
      )}

      {gtmImport.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">GTM import</h2>
          <div className="space-y-4">
            {gtmImport.map((item) => (
              <ProviderCard key={item.provider} item={item} />
            ))}
          </div>
        </div>
      )}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm text-muted-foreground">Your own enrichment provider API keys are under Data providers.</p>
          <Link href="/settings/data-providers">
            <Button variant="outline" size="sm">
              Open Data providers
            </Button>
          </Link>
        </CardContent>
      </Card>
    </PageShell>
  );
}
