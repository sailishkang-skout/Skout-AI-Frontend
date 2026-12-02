"use client";

import dynamic from "next/dynamic";
import { ChartLoading } from "@/components/ui/chart-loading";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Coins, List, Search, Users, Zap, Briefcase, Mail } from "lucide-react";
import { DemoBanner } from "@/components/layout/demo-banner";
import { DashboardCommandCenter } from "@/components/dashboard/dashboard-command-center";
import { SetupChecklistCard } from "@/components/dashboard/setup-checklist-card";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { useAuthReady } from "@/lib/api-client";
import { DASHBOARD_FUNNEL_KEY, DASHBOARD_SUMMARY_KEY, useDashboardApi } from "@/lib/dashboard";
import { useDealsApi } from "@/lib/crm/deals";
import { useMeetingsApi } from "@/lib/crm/meetings";
import { Skeleton } from "@/components/ui/skeleton";
import { AiInsightsFeed } from "@/components/dashboard/ai-insights-feed";
import { DashboardActivityFeed } from "@/components/dashboard/dashboard-activity-feed";
import { FeatureLock } from "@/components/access/feature-lock";
import { useFeatureOn } from "@/lib/access";

// Recharts is heavy; load it after the page itself is usable.
const GtmFunnel = dynamic(() => import("@/components/dashboard/gtm-funnel").then((m) => m.GtmFunnel), {
  ssr: false,
  loading: () => <ChartLoading className="h-[348px]" />,
});

export default function DashboardPage() {
  const authReady = useAuthReady();
  const dashboardApi = useDashboardApi();
  const dealsApi = useDealsApi();
  const meetingsApi = useMeetingsApi();
  // Early access: areas not on the plan are blurred here, and their data is never requested.
  const crmOn = useFeatureOn("crm");

  const summary = useQuery({
    queryKey: DASHBOARD_SUMMARY_KEY,
    queryFn: async () => (await dashboardApi.getSummary()).data,
    enabled: authReady,
    staleTime: 30_000,
  });

  const funnel = useQuery({
    queryKey: DASHBOARD_FUNNEL_KEY,
    queryFn: async () => (await dashboardApi.getFunnel()).data,
    enabled: authReady,
    staleTime: 30_000,
  });

  // apps/api has no server-to-server path into apps/crm's tables (§7.1), so the funnel's final
  // two stages and the "Pipeline Ops" KPI are composed client-side from CRM's own endpoints.
  const dealsCreated = useQuery({
    queryKey: ["dashboard", "deals-created-count"],
    queryFn: () => dealsApi.getCreatedCount(),
    enabled: authReady && crmOn,
    staleTime: 30_000,
  });

  const dealsSummary = useQuery({
    queryKey: ["dashboard", "deals-summary"],
    queryFn: () => dealsApi.getSummary(),
    enabled: authReady && crmOn,
    staleTime: 30_000,
  });

  const meetingsBooked = useQuery({
    queryKey: ["dashboard", "meetings-booked-count"],
    queryFn: () => meetingsApi.getBookedCount(),
    enabled: authReady && crmOn,
    staleTime: 30_000,
  });

  const data = summary.data;

  // Without CRM the funnel stops at "Replied": meetings and opportunities live in the CRM service.
  const funnelLoading = funnel.isLoading || (crmOn && (dealsCreated.isLoading || meetingsBooked.isLoading));
  const funnelData =
    funnel.data && (!crmOn || (dealsCreated.data && meetingsBooked.data))
      ? {
          discovered: funnel.data.discovered,
          enriched: funnel.data.enriched,
          inSequence: funnel.data.inSequence,
          replied: funnel.data.replied,
          meetings: crmOn ? meetingsBooked.data?.count : undefined,
          opportunities: crmOn ? dealsCreated.data?.count : undefined,
        }
      : undefined;

  return (
    <PageShell data-testid="page-dashboard" width="wide">
      <PageHeader
        title="GTM Command Center"
        description={
          data
            ? `${data.workspaceName} — Pipeline, priorities and live GTM activity.`
            : "Your revenue command center."
        }
      />

      <DemoBanner />
      <SetupChecklistCard />

      {!data?.icpConfigured && (
        <Alert variant="warning">
          Set up your ICP to unlock lead scoring.{" "}
          <Link href="/onboarding" className="font-medium underline underline-offset-2">
            Complete ICP setup
          </Link>
        </Alert>
      )}

      {summary.error && (
        <Alert variant="error" title="Something went wrong" dismissible onRetry={() => summary.refetch()}>
          We couldn&apos;t load your dashboard. Please try again.
        </Alert>
      )}

      {/* KPI Row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        {summary.isLoading ? (
          Array.from({ length: 5 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="flex items-center gap-3 pt-6">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-6 w-16" />
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          <>
            <StatCard icon={Coins} label="Credits remaining" value={data?.credits?.toLocaleString() ?? "—"} href="/settings/workspace" />
            <StatCard icon={Users} label="Total Prospects" value={data?.totalProspectsInLists?.toLocaleString() ?? "—"} href="/lists" />
            <FeatureLock feature="enrichment">
              <StatCard icon={Zap} label="Enriched (7d)" value={data?.enrichedThisWeek?.toLocaleString() ?? "—"} href="/enrichment" />
            </FeatureLock>
            <FeatureLock feature="sequences">
              <StatCard
                icon={Mail}
                label="Active in Sequence"
                value={funnel.data?.activeInSequence?.toLocaleString() ?? "—"}
                href="/sequences"
              />
            </FeatureLock>
            <FeatureLock feature="crm">
              <StatCard
                icon={Briefcase}
                label="Pipeline Ops"
                value={dealsSummary.data?.openDeals?.toLocaleString() ?? "—"}
                href="/crm/deals"
              />
            </FeatureLock>
          </>
        )}
      </div>

      {/* Visual Funnel */}
      <div className="mt-6">
        <GtmFunnel data={funnelData} isLoading={funnelLoading} />
      </div>

      {/* Main Grid: CommandCenter (Decisions/Signals) + AI Insights + Activity */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Left Column (2/3 width) */}
        <div className="flex flex-col gap-6 lg:col-span-2">
          {!summary.isLoading && data && <DashboardCommandCenter summary={data} />}
        </div>
        
        {/* Right Column (1/3 width) */}
        <div className="flex flex-col gap-6">
          <FeatureLock feature="ai" className="flex-1 min-h-[350px]">
            <div className="flex-1 min-h-[350px]">
              <AiInsightsFeed summary={data} isLoading={summary.isLoading} />
            </div>
          </FeatureLock>
          <div className="flex-1 min-h-[350px]">
            <DashboardActivityFeed summary={data} isLoading={summary.isLoading} />
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  href: string;
}) {
  return (
    <Link href={href}>
      <Card className="transition-colors hover:bg-muted/40">
        <CardContent className="p-4">
          <div>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className="h-3.5 w-3.5" />
              {label}
            </p>
            <p className="text-3xl tabular-nums font-serif font-normal leading-tight">{value}</p>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
