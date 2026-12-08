"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { useAiOpsApi, type AiDataProcessing } from "@/lib/advanced";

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

/** Revenue first: it is where a buyer asks what the AI sees. */
const AREA_ORDER = ["Revenue", "Outreach", "Inbox", "Prospecting & data", "Assistant & workflows"];
const FEATURE_LINKS: Record<string, string> = {
  "Deal health": "/crm/intelligence",
  Forecast: "/admin/reporting",
  "GTM learning": "/admin/gtm-learning",
  "CRO Copilot": "/admin/cro",
  "CRO Copilot dashboard": "/admin/cro",
};

type AreaRow =
  | { kind: "local"; feature: string; basis: string }
  | { kind: "ai"; purpose: string; feature: string; dataSent: string[]; redacted: boolean };

function groupByArea(d: AiDataProcessing): Array<{ area: string; rows: AreaRow[] }> {
  const groups = new Map<string, AreaRow[]>();
  const push = (area: string, row: AreaRow) => groups.set(area, [...(groups.get(area) ?? []), row]);
  for (const c of d.computedInSkout ?? []) push(c.area, { kind: "local", feature: c.feature, basis: c.basis });
  for (const f of d.features) push(f.area ?? "Other", { kind: "ai", purpose: f.purpose, feature: f.feature, dataSent: f.dataSent, redacted: f.emailsAndPhonesRedacted });
  const rank = (a: string) => (AREA_ORDER.indexOf(a) === -1 ? AREA_ORDER.length : AREA_ORDER.indexOf(a));
  return Array.from(groups.entries()).sort((a, b) => rank(a[0]) - rank(b[0])).map(([area, rows]) => ({ area, rows }));
}

function FeatureName({ name }: { name: string }) {
  const href = FEATURE_LINKS[name];
  return href ? (
    <Link href={href} className="font-medium hover:underline">
      {name}
    </Link>
  ) : (
    <span className="font-medium">{name}</span>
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
  const d = disclosure.data?.data;
  const areas = useMemo(() => (d ? groupByArea(d) : []), [d]);
  const featureName = useMemo(() => new Map((d?.features ?? []).map((f) => [f.purpose, f.feature])), [d]);
  const usage = r?.llm.byFeature ?? [];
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
              {usage.length === 0 ? (
                <p className="text-sm text-muted-foreground">No AI activity in this window.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th>Feature</th>
                      <th className="text-right">Uses</th>
                      <th className="text-right">Failed</th>
                      <th className="text-right">Median response</th>
                      <th className="text-right">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.map((row) => (
                      <tr key={row.purpose} className="border-t">
                        <td>{row.feature ?? featureName.get(row.purpose) ?? "Other AI"}</td>
                        <td className="text-right">{row.calls}</td>
                        <td className="text-right">{row.errors}</td>
                        <td className="text-right">{row.p50LatencyMs < 1000 ? `${Math.round(row.p50LatencyMs)} ms` : `${(row.p50LatencyMs / 1000).toFixed(1)} s`}</td>
                        <td className="text-right">${row.costUsd.toFixed(4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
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

      {d && (
        <Card data-testid="ai-data-processing">
          <CardHeader>
            <CardTitle>How Skout&apos;s AI handles your data</CardTitle>
            <CardDescription>What each feature shares when it runs, and which ones never leave Skout.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            <ul className="grid gap-2 sm:grid-cols-2">
              {(d.commitments ?? []).map((c) => (
                <li key={c} className="flex gap-2 rounded-md border p-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
            {areas.map(({ area, rows }) => (
              <section key={area} aria-label={area}>
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{area}</h3>
                <ul className="divide-y">
                  {rows.map((row) =>
                    row.kind === "local" ? (
                      <li key={`local:${row.feature}`} className="py-1.5">
                        <FeatureName name={row.feature} /> <Badge tone="success">stays in Skout</Badge>
                        <span className="block text-xs text-muted-foreground">{row.basis}</span>
                      </li>
                    ) : (
                      <li key={row.purpose} className="py-1.5">
                        <FeatureName name={row.feature} /> {row.redacted && <Badge tone="info">contact details removed</Badge>}
                        <span className="block text-xs text-muted-foreground">Shares: {row.dataSent.join("; ")}</span>
                      </li>
                    )
                  )}
                </ul>
              </section>
            ))}
          </CardContent>
        </Card>
      )}
    </PageShell>
  );
}
