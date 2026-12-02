import { cn } from "@/lib/utils";

/** Stable pastel colour per name, so an avatar keeps its colour between visits. */
function hueFor(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

/**
 * Colour band for an ICP match score: strong, possible, weak. Strong fit is the brand copper (a
 * signal, not a health status), possible is ink, weak recedes. The number and band label are always
 * shown next to it, so the colour is never the only cue.
 */
export function fitTone(score: number | null | undefined): string {
  if (typeof score !== "number") return "text-muted-foreground";
  if (score >= 80) return "text-primary";
  if (score >= 65) return "text-foreground/70";
  return "text-muted-foreground";
}

/** Ember tints for initials avatars; one per chart series, picked by name so it stays stable. */
const AVATAR_TINTS = ["--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5"];

/**
 * An avatar wrapped in a ring that fills with the person's ICP match score. Unscored people get a
 * dashed, empty ring so "not scored yet" is visible at a glance.
 */
export function FitRing({
  name,
  score,
  size = 44,
  stroke = 3,
  className,
  title,
}: {
  name: string;
  score?: number | null;
  size?: number;
  stroke?: number;
  className?: string;
  /** Replaces the score tooltip where no score applies. */
  title?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const has = typeof score === "number";
  const pct = has ? Math.max(0, Math.min(100, score)) : 0;
  const inset = stroke + Math.round(size / 14);
  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
      title={title ?? (has ? `ICP match ${pct}` : "Not scored yet")}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-border"
          strokeDasharray={has ? undefined : "3 5"}
        />
        {has && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(c * pct) / 100} ${c}`}
            className={fitTone(score)}
          />
        )}
      </svg>
      <span
        className="absolute flex items-center justify-center rounded-full font-semibold text-foreground"
        style={{
          inset,
          background: `hsl(var(${AVATAR_TINTS[hueFor(name) % AVATAR_TINTS.length]}) / 0.2)`,
          fontSize: Math.max(11, Math.round(size / 3.6)),
        }}
        aria-hidden="true"
      >
        {initialsOf(name)}
      </span>
    </div>
  );
}
