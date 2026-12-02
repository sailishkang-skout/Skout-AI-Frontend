import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type IntegrationStatus = "connected" | "disconnected" | "pending" | "failed" | "unavailable";

const STATUS: Record<IntegrationStatus, { label: string; tone: BadgeProps["tone"] }> = {
  connected: { label: "Connected", tone: "success" },
  disconnected: { label: "Not connected", tone: "muted" },
  pending: { label: "Pending", tone: "warning" },
  failed: { label: "Needs attention", tone: "danger" },
  unavailable: { label: "Not available yet", tone: "muted" },
};

/** "Google Calendar" → GC, "HubSpot" → HS, "Apollo.io" → A. */
export function initials(name: string): string {
  const words = name.replace(/[^A-Za-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length > 1 && words[1] !== "io") return (words[0]![0]! + words[1]![0]!).toUpperCase();
  const capitals = (words[0] ?? name).match(/[A-Z]/g) ?? [];
  return (capitals.length > 1 ? capitals.slice(0, 2).join("") : (words[0] ?? name).slice(0, 1)).toUpperCase();
}

/** One integration. Every one looks the same: mark, name, what it is for, its status, what you can do. */
export function IntegrationCard({
  name,
  description,
  status,
  detail,
  action,
}: {
  name: string;
  description: string;
  /** Undefined while it is being loaded. */
  status: IntegrationStatus | undefined;
  /** The connected account, key hint, or what went wrong. */
  detail?: string | null;
  action?: React.ReactNode;
}) {
  const unavailable = status === "unavailable";
  return (
    <Card className={cn("flex h-full flex-col", unavailable && "border-dashed bg-transparent")}>
      <CardContent className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold",
              unavailable ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary"
            )}
          >
            {initials(name)}
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-sm font-semibold">{name}</h3>
            <div className="mt-1">{status && <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>}</div>
          </div>
        </div>
        <p className="flex-1 text-sm text-muted-foreground">{description}</p>
        {(detail || action) && (
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 border-t pt-3">
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={detail ?? undefined}>
              {detail}
            </span>
            {action}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
