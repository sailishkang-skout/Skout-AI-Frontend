"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GuideLink } from "@/components/guides/guide-link";
import { HubspotSetup } from "@/components/integrations/hubspot-setup";
import { IntegrationCard, type IntegrationStatus } from "@/components/integrations/integration-card";
import { ProviderSetup } from "@/components/integrations/provider-setup";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { GoogleSheetsCard } from "@/components/settings/google-sheets-card";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useFeatureOn } from "@/lib/access";
import { authQueryOptions, formatQueryError, useAuthReady } from "@/lib/api-client";
import { useCrmApi } from "@/lib/crm";
import { useGoogleCalendarApi } from "@/lib/google-calendar";
import { SHEETS_CONNECTION_KEY, useGoogleSheetsApi } from "@/lib/google-sheets";
import { type IntegrationItem, useIntegrationsApi } from "@/lib/integrations";

type Category = "crm" | "messaging" | "calendar" | "import";

const CATEGORY_LABEL: Record<Category, string> = {
  crm: "CRM",
  messaging: "Messaging",
  calendar: "Calendar",
  import: "Import",
};

interface Entry {
  key: string;
  category: Category;
  name: string;
  description: string;
  status: IntegrationStatus | undefined;
  detail?: string | null;
  /** Where the setup lives: here in a panel, on its own page, or nowhere yet. */
  setup: "panel" | { href: string } | null;
}

function providerStatus(item: IntegrationItem): IntegrationStatus {
  if (item.status === "error" || item.status === "invalid" || item.status === "failed") return "failed";
  if (item.connected) return "connected";
  return item.status === "pending" ? "pending" : "disconnected";
}

function IntegrationsPage() {
  const authReady = useAuthReady();
  const searchParams = useSearchParams();
  const api = useIntegrationsApi();
  const crmApi = useCrmApi();
  const calendarApi = useGoogleCalendarApi();
  const sheetsApi = useGoogleSheetsApi();
  const sheetsOffered = useFeatureOn("workbooks_v2");
  const [category, setCategory] = useState<"all" | Category>("all");
  const [open, setOpen] = useState<string | null>(() => searchParams.get("open"));

  const providers = useQuery({ queryKey: ["integrations"], queryFn: api.list, enabled: authReady });
  const crm = useQuery({ queryKey: ["crm", "connections"], queryFn: crmApi.listConnections, enabled: authReady });
  const calendar = useQuery({ queryKey: ["calendar", "connection"], queryFn: calendarApi.getStatus, enabled: authReady });
  const sheets = useQuery({ ...authQueryOptions, queryKey: SHEETS_CONNECTION_KEY, queryFn: sheetsApi.status, enabled: authReady });

  const hubspot = crm.data?.data.find((c) => c.provider === "hubspot");
  const sheetsLinked = Boolean(sheets.data && sheets.data.status !== "not_connected");
  const items = providers.data?.data ?? [];

  const entries: Entry[] = [
    {
      key: "hubspot",
      category: "crm",
      name: "HubSpot",
      description: "Import contacts into Skout lists, export enriched leads, and keep both sides in sync.",
      status: crm.isError
        ? "failed"
        : !crm.data
          ? undefined
          : !hubspot || hubspot.status === "disconnected"
            ? "disconnected"
            : hubspot.status === "connected"
              ? "connected"
              : hubspot.status === "error"
                ? "failed"
                : "pending",
      detail: crm.isError ? "Could not load its status" : hubspot?.externalAccountId ? `Portal ${hubspot.externalAccountId}` : null,
      setup: "panel",
    },
    { key: "salesforce", category: "crm", name: "Salesforce", description: "Sync accounts, contacts and deals.", status: "unavailable", setup: null },
    { key: "pipedrive", category: "crm", name: "Pipedrive", description: "Sync people, organizations and deals.", status: "unavailable", setup: null },
    // Enrichment provider keys live on Settings → Data providers.
    ...items.filter((item) => item.category !== "enrichment").map(
      (item): Entry => ({
        key: item.provider,
        category: item.category === "messaging" ? "messaging" : "import",
        name: item.name,
        description: item.description,
        status: providerStatus(item),
        detail: item.connected ? (item.keyHint ? `Key ${item.keyHint}` : null) : null,
        setup: "panel",
      })
    ),
    {
      key: "google_calendar",
      category: "calendar",
      name: "Google Calendar",
      description: "Schedule meetings with a real Meet link and invite attendees. Each teammate connects their own.",
      status: calendar.isError ? "failed" : !calendar.data ? undefined : calendar.data.connected ? "connected" : "disconnected",
      detail: calendar.isError ? "Could not load its status" : calendar.data?.connected ? calendar.data.connectedEmail : null,
      setup: { href: "/settings/calendar" },
    },
    // Only where Workbooks V2 is on, or a connection exists that someone may want to remove.
    ...(sheetsOffered || sheetsLinked
      ? [
          {
            key: "google_sheets",
            category: "import",
            name: "Google Sheets",
            description: "Add rows to workbooks from your spreadsheets. Skout only reads the ones you link.",
            status: sheets.isError
              ? "failed"
              : !sheets.data
                ? undefined
                : sheets.data.status === "connected"
                  ? "connected"
                  : sheets.data.status === "needs_reauth"
                    ? "failed"
                    : "disconnected",
            detail: sheets.isError ? "Could not load its status" : sheets.data?.status === "needs_reauth" ? "Reconnect required" : null,
            setup: "panel",
          } satisfies Entry,
        ]
      : []),
  ];

  const categories = (Object.keys(CATEGORY_LABEL) as Category[]).filter((c) => entries.some((e) => e.category === c));
  const shown = category === "all" ? categories : categories.filter((c) => c === category);
  const opened = entries.find((e) => e.key === open && e.setup === "panel");
  const openedProvider = items.find((i) => i.provider === open);

  const close = () => {
    setOpen(null);
    // So a reload does not open it, or announce a finished sign-in, again.
    if (searchParams.size > 0) window.history.replaceState(window.history.state, "", window.location.pathname);
  };

  return (
    <PageShell width="wide" data-testid="page-integrations">
      <PageHeader
        title="Integrations"
        description="Connect your CRM, LinkedIn and WhatsApp messaging, calendar and Google Sheets, and import from other tools."
        actions={<GuideLink slug="integrations" label="Integrations guide" />}
      />

      <DemoBanner />

      {providers.error && (
        <Alert variant="error" title="Couldn't load integrations" onRetry={() => providers.refetch()}>
          {formatQueryError(providers.error, "Please try again.")}
        </Alert>
      )}

      <Segmented
        aria-label="Integration category"
        value={category}
        onChange={setCategory}
        options={[{ value: "all", label: "All" }, ...categories.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))]}
      />

      {shown.map((c) => (
        <section key={c} aria-labelledby={`integrations-${c}`} className="space-y-3">
          <h2 id={`integrations-${c}`} className="text-sm font-semibold">
            {CATEGORY_LABEL[c]}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {entries
              .filter((e) => e.category === c)
              .map((e) => {
                const label = e.status === "connected" ? "Manage" : e.status === "failed" ? "Fix" : "Connect";
                return (
                  <li key={e.key} className="min-w-0">
                    <IntegrationCard
                      name={e.name}
                      description={e.description}
                      status={e.status}
                      detail={e.detail}
                      action={
                        e.setup === "panel" ? (
                          <Button
                            size="sm"
                            variant={e.status === "connected" ? "outline" : "default"}
                            aria-label={`${label} ${e.name}`}
                            onClick={() => setOpen(e.key)}
                          >
                            {label}
                          </Button>
                        ) : e.setup ? (
                          <Link
                            href={e.setup.href}
                            aria-label={`${label} ${e.name}`}
                            className={buttonVariants({ size: "sm", variant: e.status === "connected" ? "outline" : "default" })}
                          >
                            {label}
                          </Link>
                        ) : undefined
                      }
                    />
                  </li>
                );
              })}
          </ul>
        </section>
      ))}

      {providers.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="integrations-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-44 w-full rounded-lg" />
          ))}
        </div>
      )}

      {opened && (
        <Sheet open onClose={close} title={opened.name} description={opened.description} className="sm:max-w-xl">
          {opened.key === "hubspot" ? (
            <HubspotSetup />
          ) : opened.key === "google_sheets" ? (
            <GoogleSheetsCard />
          ) : openedProvider ? (
            <ProviderSetup key={openedProvider.provider} item={openedProvider} />
          ) : null}
        </Sheet>
      )}

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        Your own enrichment provider API keys are under Data providers.
        <Link href="/settings/data-providers" className="font-medium text-primary underline-offset-4 hover:underline">
          Open Data providers
        </Link>
      </p>
    </PageShell>
  );
}

export default function IntegrationsSettingsPage() {
  return (
    <Suspense>
      <IntegrationsPage />
    </Suspense>
  );
}
