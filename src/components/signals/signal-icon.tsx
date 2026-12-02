import {
  AlertTriangle,
  Banknote,
  Building2,
  Globe,
  Handshake,
  Rocket,
  Snowflake,
  Target,
  TrendingUp,
  UserRound,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const SIGNAL_ICON: Record<string, LucideIcon> = {
  recent_funding: Banknote,
  recent_hiring: TrendingUp,
  headcount_growth: TrendingUp,
  leadership_change: UserRound,
  tech_adopted: Wrench,
  tech_dropped: Wrench,
  tech_adoption: Wrench,
  product_launch: Rocket,
  market_expansion: Globe,
  new_office: Building2,
  acquisition: Handshake,
  website_change: Globe,
  engagement_decay: AlertTriangle,
  negative_sentiment: AlertTriangle,
  budget_freeze: Snowflake,
};

/** Every signal type the app knows by name. */
export const KNOWN_SIGNAL_TYPES = Object.keys(SIGNAL_ICON);

/** Decorative: always shown beside the signal's name. */
export function SignalIcon({ type, className }: { type: string; className?: string }) {
  const Icon = SIGNAL_ICON[type] ?? Target;
  return <Icon className={cn("h-3.5 w-3.5 shrink-0", className)} aria-hidden />;
}
