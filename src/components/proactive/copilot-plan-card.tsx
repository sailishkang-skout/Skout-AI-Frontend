"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, ListChecks } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatQueryError } from "@/lib/api-client";
import { useAdvancedApi } from "@/lib/advanced";

/**
 * Phase E / N6 — state a goal; Copilot prepares the steps, each waiting below for approval.
 * Nothing runs until each step is approved.
 */
export function CopilotPlanCard() {
  const api = useAdvancedApi();
  const qc = useQueryClient();
  const [objective, setObjective] = useState("");
  const plan = useMutation({
    mutationFn: (text: string) => api.plan(text),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["approval-inbox"] }),
  });
  const data = plan.data?.data;

  return (
    <Card data-testid="copilot-plan">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <ListChecks className="h-4 w-4" /> Plan with Copilot
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">Describe a goal. Copilot prepares the steps; each one waits here for your approval before it runs.</p>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-xl" placeholder="e.g. Get the Q4 fintech list into outreach this week" value={objective} onChange={(e) => setObjective(e.target.value)} />
          <Button disabled={objective.trim().length < 10 || plan.isPending} onClick={() => plan.mutate(objective.trim())}>
            {plan.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Prepare plan
          </Button>
        </div>
        {plan.isError && <Alert variant="error">{formatQueryError(plan.error, "Could not prepare a plan.")}</Alert>}
        {data && (
          <div className="space-y-2">
            <p className="font-medium">{data.summary}</p>
            <ol className="space-y-1">
              {data.steps.map((s) => (
                <li key={s.index} className="flex flex-wrap items-center gap-2">
                  <span>
                    {s.index}. {s.why}
                  </span>
                  {s.status === "awaiting_approval" ? <Badge tone="info">waiting for your approval below</Badge> : <Badge tone="muted">not prepared: {s.error}</Badge>}
                </li>
              ))}
            </ol>
            {data.openQuestions.length > 0 && (
              <ul className="list-disc pl-4 text-muted-foreground">
                {data.openQuestions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
