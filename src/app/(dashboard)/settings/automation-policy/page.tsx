"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { ACTION_LABELS, type AutonomyAction, useGovernanceApi } from "@/lib/governance";

const LEVEL_HELP: Record<number, string> = {
  0: "Off: never done; only detected and logged.",
  1: "Recommend: shown as a suggestion; a person starts it.",
  2: "Prepare: a draft or plan is prepared for review.",
  3: "Execute with permission: runs once a person approves that exact action.",
  4: "Bounded autonomous: runs on its own, within the daily cap and the kill switch.",
};

/** One editable row: level, optional daily cap, and the reason the change is made. */
function ActionRow({ action, levels, onSave, saving }: {
  action: AutonomyAction;
  levels: Array<{ level: number; name: string }>;
  onSave: (input: { actionKey: string; level: number; dailyCap: number | null; reason: string }) => void;
  saving: boolean;
}) {
  const [level, setLevel] = useState(action.level);
  const [cap, setCap] = useState(action.limits.dailyCap?.toString() ?? "");
  const [reason, setReason] = useState("");
  const changed = level !== action.level || cap !== (action.limits.dailyCap?.toString() ?? "");
  const reasonOk = reason.trim().length >= 8;

  return (
    <div className="space-y-2 border-b py-3 text-sm" data-testid={`autonomy-row-${action.actionKey}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{ACTION_LABELS[action.actionKey] ?? action.actionKey}</div>
          <div className="text-xs text-muted-foreground">
            {action.actionKey} · {action.source === "default" ? "default" : "set for this workspace"}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select className="w-56" aria-label="Autonomy level" value={String(level)} onChange={(e) => setLevel(Number(e.target.value))}>
            {levels.map((l) => (
              <option key={l.level} value={l.level}>
                {l.level} — {l.name}
              </option>
            ))}
          </Select>
          {level === 4 && (
            <Input
              className="w-28"
              type="number"
              min={0}
              placeholder="Daily cap"
              aria-label="Daily cap"
              value={cap}
              onChange={(e) => setCap(e.target.value)}
            />
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{LEVEL_HELP[level]}</p>
      {changed && (
        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-md" placeholder="Why is this changing? (required, 8+ characters)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            size="sm"
            disabled={!reasonOk || saving}
            onClick={() =>
              onSave({
                actionKey: action.actionKey,
                level,
                dailyCap: level === 4 && cap.trim() !== "" ? Number(cap) : null,
                reason: reason.trim(),
              })
            }
          >
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

/** Phase C — autonomy levels 0-4 per action, daily caps, and the workspace kill switch. */
export default function AutomationPolicyPage() {
  const authReady = useAuthReady();
  const api = useGovernanceApi();
  const qc = useQueryClient();
  const [killReason, setKillReason] = useState("");

  const settings = useQuery({ queryKey: ["autonomy"], queryFn: api.autonomy, enabled: authReady });
  const refresh = () => qc.invalidateQueries({ queryKey: ["autonomy"] });
  const setLevel = useMutation({
    mutationFn: (input: Parameters<typeof api.setLevel>[0]) => api.setLevel(input),
    onSuccess: refresh,
  });
  const setKill = useMutation({
    mutationFn: (on: boolean) => api.setKillSwitch(on, killReason.trim()),
    onSuccess: () => {
      setKillReason("");
      return refresh();
    },
  });

  const data = settings.data?.data;

  return (
    <PageShell width="wide">
      <PageHeader
        title="Autonomy"
        description="How far Skout's AI and automations may act on their own, per action. Owners and admins can change this; every change needs a reason and is recorded in the audit log."
      />

      {settings.isError && <Alert variant="error">{formatQueryError(settings.error, "Could not load autonomy settings.")}</Alert>}
      {setLevel.isError && <Alert variant="error">{formatQueryError(setLevel.error, "Could not save that change.")}</Alert>}
      {setKill.isError && <Alert variant="error">{formatQueryError(setKill.error, "Could not change the kill switch.")}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            Kill switch {data?.killSwitch ? <Badge tone="danger">On</Badge> : <Badge tone="muted">Off</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-muted-foreground">
            While on, nothing runs unattended: every action set to level 4 waits in Approvals instead. People can still approve and run things.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input className="max-w-md" placeholder="Reason (required, 8+ characters)" value={killReason} onChange={(e) => setKillReason(e.target.value)} />
            <Button
              size="sm"
              variant={data?.killSwitch ? "outline" : "destructive"}
              disabled={!data || killReason.trim().length < 8 || setKill.isPending}
              onClick={() => setKill.mutate(!data!.killSwitch)}
            >
              {data?.killSwitch ? "Turn off" : "Stop all unattended actions"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Levels by action</CardTitle>
        </CardHeader>
        <CardContent>
          {settings.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            data?.actions.map((a) => (
              <ActionRow
                key={`${a.actionKey}:${a.level}:${a.limits.dailyCap ?? ""}`}
                action={a}
                levels={data.levels}
                saving={setLevel.isPending}
                onSave={(input) => setLevel.mutate(input)}
              />
            ))
          )}
        </CardContent>
      </Card>
    </PageShell>
  );
}
