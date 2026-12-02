"use client";

import { useRouter } from "next/navigation";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardOverview } from "@/types/crm";
import { ChartSkeleton } from "@/components/ui/chart-skeleton";
import { ChartErrorState } from "@/components/ui/chart-error-state";

/** Ember chart series, in fixed order (validated for colour-blind separation in both themes). */
const STAGE_COLORS = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
  "hsl(var(--chart-5))",
  "hsl(var(--muted-foreground))",
];

/** Neighbouring slices never share a colour, including the last slice and the first. */
function stageColor(index: number, count: number): string {
  const n = STAGE_COLORS.length;
  return STAGE_COLORS[index > 0 && index === count - 1 && index % n === 0 ? 2 : index % n]!;
}

function formatTotal(value: number, currency: string): string {
  if (value >= 1_000_000) return `${currency} ${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${currency} ${(value / 1_000).toFixed(0)}k`;
  return `${currency} ${value.toFixed(0)}`;
}

export function DealDistributionDonut({
  stages,
  isLoading,
  isError,
  onRetry,
}: {
  stages?: DashboardOverview["stages"];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const router = useRouter();

  // Stage value is per-currency (never summed across currencies — a $50k deal and a ₹50k deal
  // aren't the same 50k); this chart shows whichever currency each stage's deals are actually in,
  // which in practice is one currency per workspace.
  const chartData = (stages ?? [])
    .map((stage) => ({
      stageId: stage.stageId,
      name: stage.name,
      value: stage.valueByCurrency[0]?.value ?? 0,
      currency: stage.valueByCurrency[0]?.currency ?? "USD",
      count: stage.count,
    }))
    .filter((s) => s.value > 0);

  const totalValue = chartData.reduce((sum, s) => sum + s.value, 0);
  const totalCurrency = chartData[0]?.currency ?? "USD";

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <CardTitle>Pipeline Distribution</CardTitle>
        <CardDescription>Open value by deal stage</CardDescription>
      </CardHeader>
      <CardContent className="flex-1 flex items-center justify-center min-h-[300px]">
        {isLoading ? (
          <div className="h-[250px] w-full">
            <ChartSkeleton />
          </div>
        ) : isError ? (
          <div className="h-[250px] w-full">
            <ChartErrorState onRetry={onRetry} />
          </div>
        ) : chartData.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open deals yet.</p>
        ) : (
          <div className="h-[250px] w-full relative">
            <ResponsiveContainer width="100%" height="100%" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
              <PieChart>
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const p = payload[0].payload as (typeof chartData)[number];
                      return (
                        <div className="rounded-lg border bg-background p-2 shadow-sm">
                          <div className="flex flex-col">
                            <span className="text-[0.70rem] uppercase text-muted-foreground">{p.name}</span>
                            <span className="font-bold">{formatTotal(p.value, p.currency)}</span>
                            <span className="text-[0.65rem] text-muted-foreground">{p.count} deals · click to view</span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                  stroke="none"
                  onClick={(entry) => {
                    const point = (entry as unknown as { payload: (typeof chartData)[number] }).payload;
                    router.push(`/crm/deals?stageId=${point.stageId}`);
                  }}
                >
                  {chartData.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill={stageColor(index, chartData.length)}
                      className="cursor-pointer"
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl tabular-nums font-serif font-normal leading-tight">{formatTotal(totalValue, totalCurrency)}</span>
              <span className="text-xs text-muted-foreground">Total Open</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
