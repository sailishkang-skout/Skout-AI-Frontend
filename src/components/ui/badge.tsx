import * as React from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "default" | "success" | "warning" | "danger" | "info" | "muted";

const tones: Record<BadgeTone, string> = {
  default: "bg-primary/10 text-primary dark:bg-primary/15",
  success: "bg-success/10 text-success dark:bg-success/15",
  warning: "bg-warning/10 text-warning dark:bg-warning/15",
  danger: "bg-destructive/10 text-destructive dark:bg-destructive/15",
  info: "bg-info/10 text-info dark:bg-info/15",
  muted: "bg-muted text-muted-foreground",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ className, tone = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className
      )}
      {...props}
    />
  );
}

export function statusTone(status: string): BadgeTone {
  switch (status) {
    case "completed":
    case "valid":
      return "success";
    case "running":
    case "queued":
      return "info";
    case "failed":
    case "invalid":
      return "danger";
    case "catch_all":
    case "risky":
    case "sample":
    case "skipped_insufficient_credits":
      return "warning";
    default:
      return "muted";
  }
}
