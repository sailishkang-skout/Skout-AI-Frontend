"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { type BriefClaim, useProactiveApi } from "@/lib/proactive";

function Claims({ title, claims }: { title: string; claims: BriefClaim[] }) {
  if (claims.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <ul className="mt-1 list-disc space-y-1 pl-4">
        {claims.map((c) => (
          <li key={c.text}>
            {c.text} <span className="text-xs text-muted-foreground">[{c.sources.join(", ")}]</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Phase D / N4 — AI brief for an account. Every statement is labelled AI-inferred and cites the
 * numbered facts it came from; the facts are listed underneath with their trust level.
 */
export function AccountBriefCard({ companyId }: { companyId: string }) {
  const authReady = useAuthReady();
  const api = useProactiveApi();
  const qc = useQueryClient();
  const brief = useQuery({
    queryKey: ["account-brief", companyId],
    queryFn: () => api.accountBrief(companyId),
    enabled: authReady && Boolean(companyId),
    staleTime: 5 * 60_000,
  });
  const refresh = async () => {
    const fresh = await api.accountBrief(companyId, true);
    qc.setQueryData(["account-brief", companyId], fresh);
  };
  const data = brief.data?.data;

  return (
    <Card data-testid="account-brief">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4" /> Account brief <Badge tone="info">AI-inferred</Badge>
          </CardTitle>
          <Button size="sm" variant="ghost" onClick={() => void refresh()} aria-label="Refresh brief">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {brief.isError && <Alert variant="error">{formatQueryError(brief.error, "Could not load the brief.")}</Alert>}
        {brief.isLoading && <p className="text-muted-foreground">Writing the brief…</p>}
        {data && !data.brief && <p className="text-muted-foreground">AI summaries are not configured; the facts below are what Skout knows.</p>}
        {data?.brief && (
          <>
            <p>{data.brief.summary}</p>
            <Claims title="What changed" claims={data.brief.whatChanged} />
            <Claims title="Risks" claims={data.brief.risks} />
            <Claims title="Next steps" claims={data.brief.nextSteps} />
          </>
        )}
        {data && data.facts.length > 0 && (
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">Sources ({data.facts.length})</summary>
            <ol className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {data.facts.map((f) => (
                <li key={f.n}>
                  {f.n}. <span className="uppercase">[{f.assertion}]</span> {f.assertion === "untrusted" ? "Their own words (email)" : f.text}
                </li>
              ))}
            </ol>
          </details>
        )}
        {data && <p className="text-[11px] text-muted-foreground">Generated {new Date(data.generatedAt).toLocaleString()}{data.cached ? " (cached)" : ""}</p>}
      </CardContent>
    </Card>
  );
}
