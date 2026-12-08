"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SideEffectPreview } from "@/components/vision/side-effect-preview";
import { CopilotPlanCard } from "@/components/proactive/copilot-plan-card";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { ACTION_LABELS, KIND_LABELS, type ApprovalRequest, useGovernanceApi } from "@/lib/governance";

function expiresIn(iso: string): string {
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (mins <= 0) return "expired";
  if (mins < 60) return `expires in ${mins} min`;
  return `expires in ${Math.round(mins / 60)} h`;
}

function requester(r: ApprovalRequest): string {
  if (r.requestedBy.type === "agent") return "Copilot";
  if (r.actionKey === "activation_rule.run") return "An automation rule";
  return r.requestedBy.type === "user" ? "A teammate" : "Skout";
}

/**
 * Phase C — one inbox for everything waiting for a person. Requests are decided here; older
 * queues are listed with links to where they are decided.
 */
export default function ApprovalsPage() {
  const authReady = useAuthReady();
  const api = useGovernanceApi();
  const qc = useQueryClient();

  const inbox = useQuery({ queryKey: ["approval-inbox"], queryFn: api.inbox, enabled: authReady });
  const refresh = () => qc.invalidateQueries({ queryKey: ["approval-inbox"] });
  const approve = useMutation({ mutationFn: (id: string) => api.approve(id), onSuccess: refresh });
  const reject = useMutation({ mutationFn: (id: string) => api.reject(id), onSuccess: refresh });

  const data = inbox.data?.data;
  const requests = data?.requests ?? [];
  const views = (data?.views ?? []).filter((v) => v.count > 0);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Approvals"
        description="Everything waiting for a person before it runs: Copilot actions, rule firings, drafts, workflow steps and Dexter plans."
      />

      <CopilotPlanCard />

      {inbox.isError && <Alert variant="error">{formatQueryError(inbox.error, "Could not load approvals.")}</Alert>}
      {approve.isError && <Alert variant="error">{formatQueryError(approve.error, "Could not approve that.")}</Alert>}
      {reject.isError && <Alert variant="error">{formatQueryError(reject.error, "Could not reject that.")}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle>Waiting for you {requests.length > 0 && <Badge className="ml-2">{requests.length}</Badge>}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {inbox.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is waiting for you.</p>
          ) : (
            requests.map((r) => {
              const busy = (approve.isPending && approve.variables === r.id) || (reject.isPending && reject.variables === r.id);
              return (
                <div key={r.id} className="space-y-2 rounded-md border p-3 text-sm" data-testid="approval-request">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">{KIND_LABELS[r.kind] ?? r.kind}</Badge>
                      <span className="font-medium">{ACTION_LABELS[r.policyKey] ?? r.actionKey}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {requester(r)} · {expiresIn(r.expiresAt)}
                    </span>
                  </div>
                  {r.preview.scope && <p className="text-muted-foreground">{r.preview.scope}</p>}
                  {(r.preview.externalSideEffects?.length ?? 0) > 0 && (
                    <SideEffectPreview effects={r.preview.externalSideEffects!} affectedCount={r.preview.affectedRecordCount} />
                  )}
                  {(r.preview.creditCost ?? 0) > 0 && <p className="text-xs text-warning">Spends up to {r.preview.creditCost} credits.</p>}
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => approve.mutate(r.id)}>
                      {approve.isPending && approve.variables === r.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Approve and run
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => reject.mutate(r.id)}>
                      Reject
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {views.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Also waiting</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {views.map((v) => (
              <div key={v.kind} className="space-y-1 py-2 text-sm">
                <Link href={v.href} className="flex items-center justify-between gap-2 font-medium hover:underline">
                  <span>
                    {v.label} <Badge tone="muted">{v.count}</Badge>
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                {v.items?.slice(0, 5).map((item) => (
                  <Link key={item.id} href={item.href} className="block truncate pl-2 text-muted-foreground hover:underline">
                    {item.title}
                  </Link>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </PageShell>
  );
}
