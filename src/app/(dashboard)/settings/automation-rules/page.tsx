"use client";

/** R13.4 — auto-activation rules settings page. */

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, History, ListChecks, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { GuideLink } from "@/components/guides/guide-link";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { KNOWN_SIGNAL_TYPES, SignalIcon } from "@/components/signals/signal-icon";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { useActivationRulesApi } from "@/lib/automation-rules";
import { useEnrichmentApi } from "@/lib/enrichment";
import { useSequencesApi } from "@/lib/sequences";
import { signalLabel } from "@/lib/signals";
import type { ActivationRule, ActivationTargetAction } from "@/types/api";

const MAX_ACTIVE_RULES = 5;

const ACTION_LABEL: Record<ActivationTargetAction, string> = {
  activate: "Activate prospect",
  add_to_list: "Add to list",
  enroll_sequence: "Enroll in sequence",
};

/** The workspace's lists and sequences, for choosing a target and for naming the one a rule has. */
function useTargets(enabled: boolean) {
  const enrichmentApi = useEnrichmentApi();
  const sequencesApi = useSequencesApi();
  const lists = useQuery({ queryKey: ["lists"], queryFn: enrichmentApi.listLists, enabled });
  const sequences = useQuery({ queryKey: ["sequences"], queryFn: sequencesApi.list, enabled });
  const names = useMemo(
    () => new Map([...(lists.data?.data ?? []), ...(sequences.data?.data ?? [])].map((t) => [t.id, t.name] as const)),
    [lists.data, sequences.data]
  );
  return { lists, sequences, names, loading: lists.isLoading || sequences.isLoading };
}

export default function AutomationRulesPage() {
  const confirm = useConfirm();
  const authReady = useAuthReady();
  const rulesApi = useActivationRulesApi();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [runsForRule, setRunsForRule] = useState<ActivationRule | null>(null);

  const rules = useQuery({
    queryKey: ["activation-rules"],
    queryFn: rulesApi.list,
    enabled: authReady,
  });

  const targets = useTargets(authReady);
  const activeCount = (rules.data?.data ?? []).filter((r) => r.enabled).length;

  const toggleEnabled = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => rulesApi.setEnabled(id, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["activation-rules"] }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => rulesApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["activation-rules"] }),
  });

  return (
    <PageShell width="wide">
      <PageHeader
        title="Auto-activation rules"
        description="When a prospect crosses a score threshold (and, optionally, matches a signal), automatically activate, list, or enroll them — capped at 5 active rules so automation stays reviewable."
        actions={
          <>
            <GuideLink slug="automation-rules" label="Rules guide" compact />
            <Button onClick={() => setCreateOpen(true)} disabled={activeCount >= MAX_ACTIVE_RULES && !rules.isLoading}>
              <Plus className="h-4 w-4" />
              New rule
            </Button>
          </>
        }
      />

      {activeCount >= MAX_ACTIVE_RULES && (
        <Alert variant="warning">
          You have {MAX_ACTIVE_RULES} active rules — the limit. Disable one before adding another.
        </Alert>
      )}

      {rules.isError && (
        <Alert variant="error" onRetry={() => rules.refetch()}>
          {formatQueryError(rules.error, "Could not load rules.")}
        </Alert>
      )}
      {(toggleEnabled.isError || remove.isError) && (
        <Alert variant="error">{formatQueryError(toggleEnabled.error ?? remove.error, "Could not change that rule.")}</Alert>
      )}

      {rules.isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="rules-loading">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-48 w-full rounded-lg" />
          ))}
        </div>
      )}

      {rules.isSuccess && rules.data.data.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <ListChecks className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="max-w-sm text-sm text-muted-foreground">
              No rules yet. Create one to automate what happens when a prospect scores high.
            </p>
            <Button variant="outline" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              New rule
            </Button>
          </CardContent>
        </Card>
      )}

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(rules.data?.data ?? []).map((rule) => {
          const targetName = rule.targetId ? targets.names.get(rule.targetId) : undefined;
          return (
            <li key={rule.id} className="min-w-0">
              <Card className="flex h-full flex-col">
                <CardContent className="flex flex-1 flex-col gap-4 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="min-w-0 break-words text-base font-semibold">{rule.name}</h2>
                    <Badge tone={rule.enabled ? "success" : "muted"} className="shrink-0">
                      {rule.enabled ? "Active" : "Disabled"}
                    </Badge>
                  </div>
                  <dl className="flex-1 space-y-2.5 text-sm">
                    <div>
                      <dt className="text-xs font-medium text-muted-foreground">When</dt>
                      <dd className="mt-0.5">
                        Score is {rule.scoreThreshold} or higher
                        {rule.signalType && (
                          <span className="mt-1 flex items-center gap-1.5">
                            <SignalIcon type={rule.signalType} className="text-primary" />
                            and “{signalLabel(rule.signalType)}” is active
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-muted-foreground">Then</dt>
                      <dd className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
                        {ACTION_LABEL[rule.targetAction]}
                        {rule.targetId && (
                          <>
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                            <span className="min-w-0 break-words font-medium">
                              {targetName ?? (targets.loading ? "…" : "a list or sequence that is no longer available")}
                            </span>
                          </>
                        )}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={toggleEnabled.isPending || (!rule.enabled && activeCount >= MAX_ACTIVE_RULES)}
                      onClick={() => toggleEnabled.mutate({ id: rule.id, enabled: !rule.enabled })}
                    >
                      {rule.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setRunsForRule(rule)}>
                      <History className="h-4 w-4" />
                      View runs
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto px-2 text-muted-foreground hover:text-destructive"
                      aria-label={`Delete rule ${rule.name}`}
                      disabled={remove.isPending}
                      onClick={async () => {
                        const ok = await confirm({
                          title: "Delete this rule?",
                          description: `“${rule.name}” stops running. What it already did stays as it is.`,
                          confirmLabel: "Delete rule",
                          destructive: true,
                        });
                        if (ok !== null) remove.mutate(rule.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>

      <CreateRuleDialog open={createOpen} onClose={() => setCreateOpen(false)} />
      {runsForRule && <RuleRunsDialog rule={runsForRule} onClose={() => setRunsForRule(null)} />}
    </PageShell>
  );
}

const EMPTY_RULE = {
  name: "",
  scoreThreshold: "80",
  signalType: "",
  targetAction: "activate" as ActivationTargetAction,
  targetId: "",
};

function CreateRuleDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rulesApi = useActivationRulesApi();
  const queryClient = useQueryClient();
  const targets = useTargets(open);
  const [form, setForm] = useState(EMPTY_RULE);
  const patch = (next: Partial<typeof EMPTY_RULE>) => setForm((f) => ({ ...f, ...next }));

  const create = useMutation({
    mutationFn: () =>
      rulesApi.create({
        name: form.name.trim(),
        scoreThreshold: Number(form.scoreThreshold),
        signalType: form.signalType || undefined,
        targetAction: form.targetAction,
        targetId: needsTarget ? form.targetId : undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activation-rules"] });
      setForm(EMPTY_RULE);
      onClose();
    },
  });

  const needsTarget = form.targetAction !== "activate";
  const score = Number(form.scoreThreshold);
  const scoreOk = form.scoreThreshold.trim() !== "" && Number.isInteger(score) && score >= 0 && score <= 100;
  const toList = form.targetAction === "add_to_list";
  const source = toList ? targets.lists : targets.sequences;
  const options = (source.data?.data ?? []).map((t) => ({
    value: t.id,
    label: t.name,
    detail: "prospectCount" in t ? `${t.prospectCount.toLocaleString()} prospects` : "status" in t ? String(t.status) : undefined,
  }));

  return (
    <Dialog open={open} onClose={onClose} title="New auto-activation rule" className="max-w-lg">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        {create.isError && <Alert variant="error">{formatQueryError(create.error, "Could not create rule.")}</Alert>}
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Rule name</span>
          <Input value={form.name} maxLength={255} onChange={(e) => patch({ name: e.target.value })} placeholder="Hot leads to outbound" />
        </label>

        <fieldset className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-semibold">When</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Score is at least</span>
              <Input
                type="number"
                min={0}
                max={100}
                step={1}
                value={form.scoreThreshold}
                aria-invalid={!scoreOk}
                onChange={(e) => patch({ scoreThreshold: e.target.value })}
              />
              <span className={scoreOk ? "block text-xs text-muted-foreground" : "block text-xs text-destructive"}>
                A whole number from 0 to 100.
              </span>
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">And this signal is active</span>
              <Select value={form.signalType} onChange={(e) => patch({ signalType: e.target.value })}>
                <option value="">Any (no signal needed)</option>
                {KNOWN_SIGNAL_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {signalLabel(type)}
                  </option>
                ))}
              </Select>
            </label>
          </div>
        </fieldset>

        <fieldset className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-semibold">Then</legend>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Action</span>
            <Select
              value={form.targetAction}
              onChange={(e) => patch({ targetAction: e.target.value as ActivationTargetAction, targetId: "" })}
            >
              <option value="activate">{ACTION_LABEL.activate}</option>
              <option value="add_to_list">{ACTION_LABEL.add_to_list}</option>
              <option value="enroll_sequence">{ACTION_LABEL.enroll_sequence}</option>
            </Select>
          </label>
          {needsTarget && (
            <div className="space-y-1.5">
              <span className="text-sm font-medium">{toList ? "List" : "Sequence"}</span>
              <Combobox
                key={form.targetAction}
                aria-label={toList ? "List" : "Sequence"}
                value={form.targetId}
                onChange={(targetId) => patch({ targetId })}
                options={options}
                loading={source.isLoading}
                error={source.isError ? formatQueryError(source.error, "Could not load them.") : undefined}
                placeholder={toList ? "Choose a list" : "Choose a sequence"}
                searchPlaceholder={toList ? "Search lists" : "Search sequences"}
                emptyText={toList ? "No lists found." : "No sequences found."}
              />
            </div>
          )}
        </fieldset>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!form.name.trim() || !scoreOk || (needsTarget && !form.targetId) || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            Create rule
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** R3 — a firing the workspace's Policy Gateway held for approval (activation_rule.fire). */
const HELD_PREFIX = "proposed:";
const isHeldRun = (actionTaken: string) => actionTaken.startsWith(HELD_PREFIX);

function RuleRunsDialog({ rule, onClose }: { rule: ActivationRule; onClose: () => void }) {
  const rulesApi = useActivationRulesApi();
  const queryClient = useQueryClient();

  const runs = useQuery({
    queryKey: ["activation-rules", rule.id, "runs"],
    queryFn: () => rulesApi.listRuns(rule.id),
  });

  const reverse = useMutation({
    mutationFn: (runId: string) => rulesApi.reverseRun(runId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["activation-rules", rule.id, "runs"] }),
  });

  const approve = useMutation({
    mutationFn: (runId: string) => rulesApi.approveRun(runId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["activation-rules", rule.id, "runs"] }),
  });

  return (
    <Dialog open onClose={onClose} title={`Runs — ${rule.name}`}>
      <div className="space-y-3">
        {runs.isError && <Alert variant="error">{formatQueryError(runs.error, "Could not load this rule's runs.")}</Alert>}
        {reverse.isError && <Alert variant="error">{formatQueryError(reverse.error, "Could not reverse that run.")}</Alert>}
        {approve.isError && <Alert variant="error">{formatQueryError(approve.error, "Could not approve that run.")}</Alert>}
        {runs.isError ? null : runs.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (runs.data?.data.length ?? 0) === 0 ? (
          <p className="text-sm text-muted-foreground">This rule hasn&apos;t fired yet.</p>
        ) : (
          <div className="divide-y">
            {runs.data!.data.map((run) => {
              const held = isHeldRun(run.actionTaken);
              const action = (held ? run.actionTaken.slice(HELD_PREFIX.length) : run.actionTaken) as ActivationTargetAction;
              return (
              <div key={run.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <p className="font-medium">
                    {ACTION_LABEL[action] ?? action}
                    {held && !run.reversedAt && <span className="ml-2 text-xs font-normal text-amber-600">Waiting for approval</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    prospect {run.prospectId} · {new Date(run.createdAt).toLocaleString()}
                  </p>
                </div>
                {run.reversedAt ? (
                  <Badge tone="muted">{held ? "Dismissed" : "Reversed"}</Badge>
                ) : held ? (
                  <div className="flex gap-2">
                    <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(run.id)}>
                      Approve
                    </Button>
                    <Button variant="outline" size="sm" disabled={reverse.isPending} onClick={() => reverse.mutate(run.id)}>
                      Dismiss
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={reverse.isPending}
                    onClick={() => reverse.mutate(run.id)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reverse
                  </Button>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>
    </Dialog>
  );
}
