"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BarChart3, Download } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError } from "@/lib/api-client";
import { API_PRICE_LABELS, useDeveloperApi } from "@/lib/developer-api";
import { triggerBlobDownload } from "@/lib/import-prospects";
import { USAGE_CHART_DAYS, UsageChart, type UsageMetric } from "./usage-chart";

export const API_USAGE_QUERY_KEY = ["developer", "usage"] as const;

const n = (v: number) => v.toLocaleString();

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

/**
 * PAPI-083 (UI-3): credit balance, API spend, a daily chart by endpoint, recent requests, the
 * workspace's current price list and a CSV export. Owners and admins only (the API refuses members).
 */
export function ApiUsageCard() {
  const api = useDeveloperApi();
  const [metric, setMetric] = useState<UsageMetric>("requests");
  const usage = useQuery({ queryKey: API_USAGE_QUERY_KEY, queryFn: api.getUsage });
  const exportCsv = useMutation({
    mutationFn: api.downloadUsageCsv,
    onSuccess: (blob) => triggerBlobDownload(blob, `skout-api-usage-${new Date().toISOString().slice(0, 10)}.csv`),
  });
  const d = usage.data?.data;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" aria-hidden />
            <CardTitle>Usage</CardTitle>
          </div>
          <Button size="sm" variant="outline" onClick={() => exportCsv.mutate()} disabled={exportCsv.isPending || !d}>
            <Download className="mr-1.5 h-4 w-4" aria-hidden />
            {exportCsv.isPending ? "Exporting…" : "Export CSV"}
          </Button>
        </div>
        <CardDescription>API calls and the Data Credits they used over the last {USAGE_CHART_DAYS} days. Days are in UTC.</CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {exportCsv.isError ? <Alert variant="error">{formatQueryError(exportCsv.error, "Could not export the usage CSV.")}</Alert> : null}
        {usage.isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : usage.isError || !d ? (
          <Alert variant="error">{formatQueryError(usage.error, "Could not load API usage.")}</Alert>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Credit balance" value={n(d.credits.balance)} />
              <Stat label="Available" value={n(d.credits.available)} hint={d.credits.held ? `${n(d.credits.held)} held for running calls` : undefined} />
              <Stat label="API credits today" value={n(d.spent.today)} />
              <Stat label="API credits this month" value={n(d.spent.this_month)} />
            </div>

            <section className="space-y-2" aria-label="Usage chart">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">By day and endpoint</h3>
                <Select value={metric} onChange={(e) => setMetric(e.target.value as UsageMetric)} aria-label="Chart metric" className="w-36">
                  <option value="requests">Requests</option>
                  <option value="credits">Credits</option>
                </Select>
              </div>
              <UsageChart daily={d.daily} metric={metric} />
            </section>

            <section className="space-y-2" aria-label="Recent requests">
              <h3 className="text-sm font-medium">Recent requests</h3>
              {d.recent.length === 0 ? (
                <p className="text-sm text-muted-foreground">No requests yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3">Time</th>
                        <th className="py-2 pr-3">Key</th>
                        <th className="py-2 pr-3">Request</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3 text-right">Credits</th>
                        <th className="py-2">Request ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.recent.map((r) => (
                        <tr key={r.request_id} className="border-t border-border align-top">
                          <td className="py-2 pr-3 text-xs whitespace-nowrap">{new Date(r.created_at).toLocaleString()}</td>
                          <td className="py-2 pr-3 text-xs">
                            {r.key ? (
                              <>
                                <div className="font-medium">{r.key.name}</div>
                                <div className="font-mono text-muted-foreground">{r.key.masked_key}</div>
                              </>
                            ) : (
                              <span className="text-muted-foreground">Deleted key</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 font-mono text-xs">
                            {r.method} {r.endpoint}
                          </td>
                          <td className="py-2 pr-3">
                            <Badge tone={r.status < 400 ? "success" : r.status < 500 ? "warning" : "danger"}>{r.status}</Badge>
                            {r.error_code ? <div className="mt-0.5 font-mono text-xs text-muted-foreground">{r.error_code}</div> : null}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{n(r.credits)}</td>
                          <td className="py-2 font-mono text-xs text-muted-foreground">{r.request_id}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="space-y-2" aria-label="Price list">
              <h3 className="text-sm font-medium">Current prices</h3>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                {Object.entries(d.prices).map(([op, credits]) => (
                  <div key={op} className="flex justify-between border-b border-border/60 py-1">
                    <dt className="text-muted-foreground">{API_PRICE_LABELS[op] ?? op}</dt>
                    <dd className="tabular-nums">
                      {n(credits)} credit{credits === 1 ? "" : "s"}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-muted-foreground">Only successful calls are charged. A price change never alters a request already made.</p>
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
