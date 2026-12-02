"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Trophy } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BarList, ChartLegend } from "@/components/ui/bar-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartLoading } from "@/components/ui/chart-loading";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { formatMoney, formatMoneyByCurrency } from "@/lib/crm-display";
import { useDealsApi } from "@/lib/crm/deals";
import { leadSourceLabel } from "@/lib/crm/lead-source";
import type { WinLoss } from "@/types/crm";

// Recharts is heavy; load it after the page itself is usable.
const StackedColumns = dynamic(() => import("@/components/analytics/stacked-columns").then((m) => m.StackedColumns), {
  ssr: false,
  loading: () => <ChartLoading className="h-[220px] border-0 p-0" />,
});

const PERIODS = [
  { value: "3", label: "3 months" },
  { value: "6", label: "6 months" },
  { value: "12", label: "12 months" },
] as const;

const WON = { label: "Won", color: "bg-success", css: "hsl(var(--success))" };
const LOST = { label: "Lost", color: "bg-muted-foreground/50", css: "hsl(var(--muted-foreground) / 0.5)" };

const percent = (share: number | null) => (share === null ? "—" : `${Math.round(share * 100)}%`);
/** Values by currency arrive unsummed; a chart has one scale, so it shows the currency with the most won. */
const mainCurrency = (data: WinLoss) => [...data.won.valueByCurrency].sort((a, b) => b.value - a.value)[0]?.currency;

function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 rounded-lg border p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-serif text-[2rem] font-normal leading-tight tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

/** How closed deals went, from the CRM's own Closed Won and Closed Lost stages. Nothing is typed in by hand. */
export function WinLossPanel() {
  const authReady = useAuthReady();
  const dealsApi = useDealsApi();
  const [months, setMonths] = useState<(typeof PERIODS)[number]["value"]>("6");
  const query = useQuery({
    queryKey: ["crm", "deals", "win-loss", months],
    queryFn: () => dealsApi.getWinLoss(Number(months)),
    enabled: authReady,
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const currency = data && mainCurrency(data);
  const closed = data ? data.won.count + data.lost.count : 0;
  const monthName = (month: string) => new Date(`${month}-15T00:00:00Z`).toLocaleDateString(undefined, { month: "short", timeZone: "UTC" });
  const rateRows = (rows: { key: string; label: string; won: number; lost: number }[]) =>
    rows.map((r) => ({
      key: r.key,
      label: r.label,
      segments: [
        { ...WON, value: r.won },
        { ...LOST, value: r.lost },
      ],
      value: `${r.won} of ${r.won + r.lost} won`,
    }));

  return (
    <Card id="win-loss" data-tour="nav-competitive" className="scroll-mt-20">
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-primary" aria-hidden />
            Win / loss
          </CardTitle>
          <CardDescription>From deals moved to Closed Won and Closed Lost.</CardDescription>
        </div>
        <Segmented aria-label="Period" value={months} onChange={setMonths} options={PERIODS} />
      </CardHeader>
      <CardContent className="space-y-6">
        {query.isError ? (
          <Alert variant="error" onRetry={() => query.refetch()}>
            {formatQueryError(query.error, "Could not load win / loss.")}
          </Alert>
        ) : !data ? (
          <div className="space-y-4" data-testid="win-loss-loading">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
        ) : closed === 0 ? (
          <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
            No deals closed in the last {months} months. Move a deal to Closed Won or Closed Lost and it shows up here.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Win rate" value={percent(data.winRate)} note={`${data.won.count} won, ${data.lost.count} lost`} />
              <Stat label="Won" value={formatMoneyByCurrency(data.won.valueByCurrency)} note={`${data.won.count} ${data.won.count === 1 ? "deal" : "deals"}`} />
              <Stat label="Lost" value={formatMoneyByCurrency(data.lost.valueByCurrency)} note={`${data.lost.count} ${data.lost.count === 1 ? "deal" : "deals"}`} />
              <Stat
                label="Time to win"
                value={data.won.averageDaysToClose === null ? "—" : `${data.won.averageDaysToClose} days`}
                note={data.lost.averageDaysToClose === null ? "Average, from creation" : `Lost deals take ${data.lost.averageDaysToClose} days`}
              />
            </div>

            <div className="grid gap-8 lg:grid-cols-2">
              <section aria-label="Deals closed per month">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Deals closed per month</h3>
                  <ChartLegend items={[WON, LOST]} />
                </div>
                <StackedColumns
                  data={data.byMonth.map((m) => ({ label: monthName(m.month), won: m.won, lost: m.lost }))}
                  series={[
                    { key: "won", label: "won", color: WON.css },
                    { key: "lost", label: "lost", color: LOST.css },
                  ]}
                />
              </section>
              {currency && (
                <section aria-label="Won value per month">
                  <h3 className="mb-2 text-sm font-semibold">Won value per month ({currency})</h3>
                  <StackedColumns
                    data={data.byMonth.map((m) => ({
                      label: monthName(m.month),
                      value: m.wonValueByCurrency.find((v) => v.currency === currency)?.value ?? 0,
                    }))}
                    series={[{ key: "value", label: "won", color: WON.css }]}
                    formatValue={(v) => formatMoney(v, currency)}
                    formatTick={(v) => Intl.NumberFormat(undefined, { notation: "compact" }).format(v)}
                  />
                </section>
              )}
              <section aria-label="By lead source">
                <h3 className="mb-3 text-sm font-semibold">By lead source</h3>
                <BarList
                  rows={rateRows(
                    data.byLeadSource.map((s) => ({ key: s.source ?? "none", label: leadSourceLabel(s.source) ?? "No source", won: s.won, lost: s.lost }))
                  )}
                />
              </section>
              <section aria-label="By owner">
                <h3 className="mb-3 text-sm font-semibold">By owner</h3>
                <BarList
                  rows={rateRows(
                    data.byOwner.slice(0, 6).map((o) => ({ key: o.ownerId ?? "none", label: o.ownerName ?? "No owner", won: o.won, lost: o.lost }))
                  )}
                />
              </section>
            </div>

            <section aria-label="Latest results">
              <h3 className="mb-2 text-sm font-semibold">Latest results</h3>
              <ul className="divide-y rounded-md border">
                {data.recent.map((deal) => (
                  <li key={deal.id}>
                    <Link href={`/crm/deals/${deal.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5 text-sm hover:bg-accent/50">
                      <Badge tone={deal.outcome === "won" ? "success" : "muted"}>{deal.outcome === "won" ? "Won" : "Lost"}</Badge>
                      <span className="min-w-0 flex-1 basis-40">
                        <span className="block truncate font-medium">{deal.name}</span>
                        {deal.companyName && <span className="block truncate text-xs text-muted-foreground">{deal.companyName}</span>}
                      </span>
                      <span className="tabular-nums">{formatMoney(deal.amount, deal.currency)}</span>
                      <span className="w-24 text-right text-xs tabular-nums text-muted-foreground">
                        {new Date(deal.closedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
