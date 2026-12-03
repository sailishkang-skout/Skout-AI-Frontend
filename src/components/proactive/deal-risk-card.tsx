"use client";

import { useQuery } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthReady } from "@/lib/api-client";
import { useAdvancedApi } from "@/lib/advanced";

const TONE = { low: "success", medium: "warning", high: "danger" } as const;

/** Phase E / N9 — why this deal is (or is not) at risk, driver by driver. Rules, not a prediction. */
export function DealRiskCard({ dealId }: { dealId: string }) {
  const authReady = useAuthReady();
  const api = useAdvancedApi();
  const risk = useQuery({ queryKey: ["deal-risk", dealId], queryFn: () => api.dealRisk(dealId), enabled: authReady && Boolean(dealId) });
  const data = risk.data?.data;
  if (!data) return null;
  return (
    <Card data-testid="deal-risk">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="h-4 w-4" /> Deal risk <Badge tone={TONE[data.level]}>{data.level}</Badge>
          <span className="text-xs font-normal text-muted-foreground">score {data.score}/100</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {data.drivers.length === 0 ? (
          <p className="text-muted-foreground">No risk drivers: recent activity, on schedule, no risk signals.</p>
        ) : (
          <ul className="space-y-1">
            {data.drivers.map((d) => (
              <li key={d.code + d.text} className="flex justify-between gap-2">
                <span>{d.text}</span>
                <span className="text-xs text-muted-foreground">+{d.weight}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
