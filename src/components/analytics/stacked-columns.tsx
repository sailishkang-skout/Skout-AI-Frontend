"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface StackedSeries {
  key: string;
  label: string;
  color: string;
}

/** Columns over time, one or more series stacked. The first series is at the bottom. */
export function StackedColumns({
  data,
  series,
  formatValue = (v) => v.toLocaleString(),
  formatTick = formatValue,
  wholeNumbers = true,
  height = 220,
}: {
  data: ({ label: string } & Record<string, number | string>)[];
  series: StackedSeries[];
  formatValue?: (value: number) => string;
  formatTick?: (value: number) => string;
  wholeNumbers?: boolean;
  height?: number;
}) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} maxBarSize={44}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis
            axisLine={false}
            tickLine={false}
            allowDecimals={!wholeNumbers}
            width={48}
            tickFormatter={formatTick}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
          />
          <Tooltip
            cursor={{ fill: "hsl(var(--muted-foreground))", opacity: 0.1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  {series.map((s) => (
                    <p key={s.key} className="mt-0.5 flex items-center gap-2 tabular-nums">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                      <span className="font-semibold">{formatValue(Number((payload[0]!.payload as Record<string, number>)[s.key] ?? 0))}</span>
                      <span className="text-muted-foreground">{s.label}</span>
                    </p>
                  ))}
                </div>
              ) : null
            }
          />
          {series.map((s, i) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="all"
              fill={s.color}
              stroke="hsl(var(--card))"
              strokeWidth={series.length > 1 ? 1 : 0}
              radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
