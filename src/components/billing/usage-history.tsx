"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartLoading } from "@/components/ui/chart-loading";
import { Pagination } from "@/components/ui/pagination";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { ANALYTICS_REPORT_KEY, formatCreditAction, useAnalyticsApi } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { downloadTransactionsCsv, TRANSACTIONS_QUERY_KEY, useWorkspaceApi } from "@/lib/workspace";

// Recharts is heavy; load it after the page itself is usable.
const DailyBarChart = dynamic(() => import("@/components/analytics/daily-bar-chart").then((m) => m.DailyBarChart), {
  ssr: false,
  loading: () => <ChartLoading className="h-40 border-0 p-0" />,
});

const PAGE_SIZE = 15;
const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-serif text-[2rem] font-normal leading-tight tabular-nums">{value}</p>
      {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

/** Where the workspace's credits went: totals and a daily chart for a period, and every transaction. */
export function UsageHistory() {
  const authReady = useAuthReady();
  const analyticsApi = useAnalyticsApi();
  const workspaceApi = useWorkspaceApi();
  const [days, setDays] = useState<(typeof PERIODS)[number]["value"]>("30");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);

  const report = useQuery({
    queryKey: [...ANALYTICS_REPORT_KEY, Number(days)],
    queryFn: async () => (await analyticsApi.getReport(Number(days))).data,
    enabled: authReady,
  });
  const actions = useQuery({
    queryKey: [...TRANSACTIONS_QUERY_KEY, "actions"],
    queryFn: async () => (await workspaceApi.getTransactionActions()).data,
    enabled: authReady,
  });
  const transactions = useQuery({
    queryKey: [...TRANSACTIONS_QUERY_KEY, "page", action, page],
    queryFn: () => workspaceApi.getTransactions(PAGE_SIZE, page * PAGE_SIZE, action || undefined),
    enabled: authReady,
    placeholderData: keepPreviousData,
  });
  const exportCsv = useMutation({
    mutationFn: async () => downloadTransactionsCsv(await workspaceApi.getAllTransactions(action || undefined)),
  });

  const credits = report.data?.credits;
  const top = credits?.byAction[0];
  const rows = transactions.data?.data ?? [];

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-base">Usage history</CardTitle>
          <CardDescription>Where your credits went, and every transaction.</CardDescription>
        </div>
        <Segmented aria-label="Period" value={days} onChange={setDays} options={PERIODS} />
      </CardHeader>
      <CardContent className="space-y-6">
        {report.isError ? (
          <Alert variant="error" onRetry={() => report.refetch()}>
            {formatQueryError(report.error, "Could not load your usage summary.")}
          </Alert>
        ) : !credits ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 w-full rounded-lg" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Spent" value={credits.spent.toLocaleString()} note={`Last ${days} days`} />
            <Stat label="Added" value={credits.added.toLocaleString()} note={`Last ${days} days`} />
            <Stat label="Average per day" value={Math.round(credits.spent / Number(days)).toLocaleString()} note="Credits spent" />
            <Stat
              label="Most used for"
              value={top ? formatCreditAction(top.action) : "—"}
              note={top ? `${top.credits.toLocaleString()} credits` : "Nothing spent yet"}
            />
          </div>
        )}

        {!report.isError && (
          <div>
            <h3 className="mb-2 text-sm font-medium">Credits spent per day</h3>
            <DailyBarChart
              data={(credits?.daily ?? []).map((d) => ({
                date: d.date,
                value: d.spent,
                hint: d.added > 0 ? `${d.added.toLocaleString()} added` : undefined,
              }))}
              isLoading={report.isLoading}
              emptyLabel="No credits spent in this period"
              valueLabel="credits"
            />
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-medium">Transactions</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter transactions by type"
                className="h-9 w-48"
                value={action}
                onChange={(e) => {
                  setAction(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">All types</option>
                {(actions.data ?? []).map((a) => (
                  <option key={a.action} value={a.action}>
                    {formatCreditAction(a.action)} ({a.count.toLocaleString()})
                  </option>
                ))}
              </Select>
              <Button variant="outline" size="sm" disabled={exportCsv.isPending || rows.length === 0} onClick={() => exportCsv.mutate()}>
                {exportCsv.isPending ? <Loader2 className="animate-spin" /> : <Download />}
                Export CSV
              </Button>
            </div>
          </div>
          {exportCsv.isError && <Alert variant="error">{formatQueryError(exportCsv.error, "Could not export the transactions.")}</Alert>}
          {transactions.isError ? (
            <Alert variant="error" onRetry={() => transactions.refetch()}>
              {formatQueryError(transactions.error, "We couldn't load your usage history.")}
            </Alert>
          ) : transactions.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : rows.length === 0 ? (
            <p className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">
              No transactions yet. Buy a credit pack, or run an enrichment, to see activity here.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full min-w-[26rem] text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Type</th>
                    <th scope="col" className="px-3 py-2 font-medium">When</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Credits</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-3 py-2 font-medium capitalize">{formatCreditAction(tx.action)}</td>
                      <td className="px-3 py-2 tabular-nums text-muted-foreground">
                        {new Date(tx.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                      </td>
                      <td className={cn("px-3 py-2 text-right font-medium tabular-nums", tx.amount > 0 && "text-success")}>
                        {tx.amount > 0 ? "+" : ""}
                        {tx.amount.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={transactions.data?.total ?? 0}
            onPageChange={setPage}
            disabled={transactions.isFetching}
            label="transactions"
          />
        </div>
      </CardContent>
    </Card>
  );
}
