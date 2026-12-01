"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DeveloperUsage } from "@/lib/developer-api";

export const USAGE_CHART_DAYS = 30;

const SERIES_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--chart-1, 210 100% 50%))",
  "hsl(var(--chart-2, 280 100% 50%))",
  "hsl(var(--chart-3, 340 100% 50%))",
  "hsl(var(--chart-4, 30 100% 50%))",
  "hsl(var(--chart-5, 160 80% 40%))",
];
/** Endpoints beyond the busiest few are folded into one series so the legend stays readable. */
const MAX_SERIES = SERIES_COLORS.length - 1;
export const OTHER_SERIES = "Other";

export type UsageMetric = "requests" | "credits";

/**
 * One row per UTC day for the last `days` days (empty days included), with one column per endpoint.
 * The busiest endpoints (by the chosen metric) get their own series; the rest go under "Other".
 */
export function usageChartRows(daily: DeveloperUsage["daily"], metric: UsageMetric, now = new Date(), days = USAGE_CHART_DAYS) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dates = Array.from({ length: days }, (_, i) => new Date(today - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  const inWindow = daily.filter((r) => dates.includes(r.date) && r[metric] > 0);

  const totals = new Map<string, number>();
  for (const r of inWindow) totals.set(r.endpoint, (totals.get(r.endpoint) ?? 0) + r[metric]);
  const ranked = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).map(([e]) => e);
  const own = ranked.length > MAX_SERIES + 1 ? ranked.slice(0, MAX_SERIES) : ranked;
  const series = ranked.length > own.length ? [...own, OTHER_SERIES] : own;

  const rows: ({ date: string } & Record<string, number | string>)[] = [];
  const byDate = new Map<string, (typeof rows)[number]>();
  for (const date of dates) {
    const row: (typeof rows)[number] = { date };
    for (const s of series) row[s] = 0;
    rows.push(row);
    byDate.set(date, row);
  }
  for (const r of inWindow) {
    const row = byDate.get(r.date);
    if (!row) continue;
    const key = own.includes(r.endpoint) ? r.endpoint : OTHER_SERIES;
    row[key] = (row[key] as number) + r[metric];
  }
  return { rows, series };
}

export function UsageChart({ daily, metric }: { daily: DeveloperUsage["daily"]; metric: UsageMetric }) {
  const { rows, series } = usageChartRows(daily, metric);
  if (series.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-sm text-muted-foreground" data-testid="usage-chart-empty">
        No API requests in the last {USAGE_CHART_DAYS} days.
      </div>
    );
  }
  const label = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <div className="h-56 w-full" data-testid="usage-chart" aria-label={`API ${metric} per day by endpoint, last ${USAGE_CHART_DAYS} days`} role="img">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.2} />
          <XAxis dataKey="date" tickFormatter={label} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} minTickGap={16} />
          <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} width={36} />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted-foreground))", opacity: 0.1 }}
            labelFormatter={(v) => `${label(String(v))} (UTC)`}
            contentStyle={{ background: "hsl(var(--background))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {series.map((s, i) => (
            <Bar key={s} dataKey={s} stackId="usage" fill={SERIES_COLORS[i % SERIES_COLORS.length]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
