"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { useAiOpsApi } from "@/lib/advanced";

const pct = (v: number | null) => (v === null ? "—" : `${Math.round(v * 100)}%`);
const duration = (s: number | null) => (s === null ? "—" : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Phase F — what the AI did, what it cost and what waited for people. Counts only, no payloads. */
export default function AiOperationsPage() {
  const authReady = useAuthReady();
  const api = useAiOpsApi();
  const [days, setDays] = useState(7);
  const ops = useQuery({ queryKey: ["ai-ops", days], queryFn: () => api.ops(days), enabled: authReady });
  const disclosure = useQuery({ queryKey: ["ai-data-processing"], queryFn: api.dataProcessing, enabled: authReady });
  const r = ops.data?.data;
  const held = (r?.policy ?? []).filter((p) => p.heldBy);
  const pending = (r?.approvals.byStatus ?? []).filter((a) => a.status === "pending").reduce((s, a) => s + a.count, 0);

  return (
    <PageShell width="wide">
      <PageHeader title="AI operations" description="What the AI did, what it cost, and what waited for people. Counts and timings only; no message contents." />
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Window</span>
        <Select className="w-32" aria-label="Window" value={String(days)} onChange={(e) => setDays(Number(e.target.value))}>
          <option value="1">1 day</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
          <option value="90">90 days</option>
        </Select>
      </div>
      {ops.isError && <Alert variant="error">{formatQueryError(ops.error, "Could not load AI operations (owners and admins only).")}</Alert>}

      {r && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="ai-ops-stats">
            <Stat label="AI spend" value={`$${r.llm.totalCostUsd.toFixed(2)}`} hint={`${r.llm.totalCalls} calls · ${pct(r.llm.errorRate)} errors`} />
            <Stat label="Waiting for approval" value={String(pending)} hint={`decided in ${duration(r.approvals.decisionSeconds.p50)} (median)`} />
            <Stat label="Attention acted on" value={pct(r.attention.acceptanceRate)} hint={`${r.attention.done} done · ${r.attention.dismissed} dismissed`} />
            <Stat label="Reply tags accepted" value={pct(r.replyTagging.acceptanceRate)} hint={`${r.replyTagging.overridden} overridden`} />
          </div>

          {(r.eventSpine.deadLettered > 0 || r.automations.outcomeUnknownSteps > 0 || (r.eventSpine.oldestWaitingSeconds ?? 0) > 600) && (
            <Alert variant="error">
              {r.eventSpine.deadLettered > 0 && <span>{r.eventSpine.deadLettered} events failed to publish and need a replay. </span>}
              {(r.eventSpine.oldestWaitingSeconds ?? 0) > 600 && <span>Events have been waiting {duration(r.eventSpine.oldestWaitingSeconds)} to publish. </span>}
              {r.automations.outcomeUnknownSteps > 0 && <span>{r.automations.outcomeUnknownSteps} automation steps have an unknown outcome and need a manual check.</span>}
            </Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle>AI cost by feature</CardTitle>
            </CardHeader>
            <CardContent>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th>Feature</th>
                    <th>Model</th>
                    <th className="text-right">Calls</th>
                    <th className="text-right">Errors</th>
                    <th className="text-right">Tokens</th>
                    <th className="text-right">Median latency</th>
                    <th className="text-right">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {r.llm.byPurposeModel.map((row) => (
                    <tr key={`${row.purpose}:${row.model}`} className="border-t">
                      <td>{row.purpose}</td>
                      <td className="text-muted-foreground">{row.model}</td>
                      <td className="text-right">{row.calls}</td>
                      <td className="text-right">{row.errors}</td>
                      <td className="text-right">{row.tokens.toLocaleString()}</td>
                      <td className="text-right">{Math.round(row.p50LatencyMs)} ms</td>
                      <td className="text-right">${row.costUsd.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {held.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Held back by your limits</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {held.map((p) => (
                  <p key={`${p.actionKey}:${p.heldBy}`}>
                    <Badge tone="warning">{p.heldBy === "kill_switch" ? "kill switch" : "daily cap"}</Badge> {p.actionKey}: {p.count}
                  </p>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {disclosure.data && (
        <Card data-testid="ai-data-processing">
          <CardHeader>
            <CardTitle>What AI features send to {disclosure.data.data.provider.name}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="text-muted-foreground">
              {disclosure.data.data.promptStorage} {disclosure.data.data.untrustedContent} {disclosure.data.data.redaction}
            </p>
            <ul className="divide-y">
              {disclosure.data.data.features.map((f) => (
                <li key={f.purpose} className="py-1.5">
                  <span className="font-medium">{f.feature}</span>{" "}
                  {f.emailsAndPhonesRedacted && <Badge tone="success">contact details removed</Badge>}
                  <span className="block text-xs text-muted-foreground">{f.dataSent.join("; ")}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </PageShell>
  );
}
