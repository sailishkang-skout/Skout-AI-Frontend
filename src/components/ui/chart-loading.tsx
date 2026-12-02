import { ChartSkeleton } from "@/components/ui/chart-skeleton";
import { cn } from "@/lib/utils";

/** Holds a chart card's space while its code loads, so the page does not jump. */
export function ChartLoading({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-xl border bg-card p-6", className)}>
      <ChartSkeleton />
    </div>
  );
}
