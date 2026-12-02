import { cn } from "@/lib/utils";

export interface BarSegment {
  label: string;
  value: number;
  /** A Tailwind background class. */
  color: string;
}

export interface BarRow {
  key: string;
  label: React.ReactNode;
  segments: BarSegment[];
  /** Shown at the end of the row, e.g. "6 of 8 won". */
  value: string;
  title?: string;
}

export function ChartLegend({ items, className }: { items: { label: string; color: string }[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground", className)}>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className={cn("h-2.5 w-2.5 rounded-sm", item.color)} aria-hidden />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * Ranked horizontal bars. Bars share one scale: the longest row, or `max` (1 for shares).
 * Every value is also written out, so nothing depends on colour or on hovering.
 */
export function BarList({ rows, max, className }: { rows: BarRow[]; max?: number; className?: string }) {
  const total = (row: BarRow) => row.segments.reduce((sum, s) => sum + s.value, 0);
  const scale = max ?? Math.max(1, ...rows.map(total));
  return (
    <ul className={cn("space-y-3", className)}>
      {rows.map((row) => (
        <li key={row.key} title={row.title ?? row.segments.map((s) => `${s.label}: ${s.value.toLocaleString()}`).join(" · ")}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">{row.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{row.value}</span>
          </div>
          <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm bg-muted" aria-hidden>
            {row.segments
              .filter((s) => s.value > 0)
              .map((s) => (
                <span key={s.label} className={cn("h-full rounded-sm", s.color)} style={{ width: `${Math.min(100, (s.value / scale) * 100)}%` }} />
              ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
