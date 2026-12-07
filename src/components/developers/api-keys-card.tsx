"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError } from "@/lib/api-client";
import {
  KEY_EXPIRY_WARNING_DAYS,
  ROTATION_GRACE_HOURS,
  daysUntil,
  useDeveloperApi,
  type ApiAddonStatus,
  type ApiKeyStatus,
  type ApiKeyView,
  type CreateApiKeyInput,
  type RotationGraceHours,
} from "@/lib/developer-api";
import { useWorkspaceMembers } from "@/lib/team";
import { isStepUpCancelled } from "@/hooks/use-step-up";
import { CreateKeyDialog } from "./create-key-dialog";
import { NewKeyDialog } from "./new-key-dialog";

export const API_KEYS_QUERY_KEY = ["developer", "keys"] as const;

const STATUS_TONE: Record<ApiKeyStatus, "success" | "warning" | "muted" | "danger"> = {
  active: "success",
  grace: "warning",
  expired: "muted",
  revoked: "danger",
  suspended: "danger",
};
const STATUS_LABEL: Record<ApiKeyStatus, string> = { active: "Active", grace: "Grace period", expired: "Expired", revoked: "Revoked", suspended: "Suspended by Skout" };

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : "Never";
}

function ExpiresIn({ k }: { k: ApiKeyView }) {
  if (k.status === "revoked" || k.status === "expired" || k.status === "suspended") return <span className="text-muted-foreground">—</span>;
  const days = daysUntil(k.expires_at);
  const soon = days <= KEY_EXPIRY_WARNING_DAYS;
  return (
    <span data-expiring-soon={soon ? "true" : undefined} className={soon ? "font-medium text-amber-600 dark:text-amber-400" : undefined}>
      {days < 1 ? "Today" : `${days} day${days === 1 ? "" : "s"}`}
    </span>
  );
}

/**
 * PAPI-081 (UI-2): list, create, rotate and revoke API keys. Owners and admins only; the page
 * doesn't render this card for members, and the API refuses them too (403).
 *
 * Live keys: `requireStepUp` asks for the password before a live key is created or rotated
 * (PAPI-082, D7); test keys never need it. Closing that prompt cancels quietly.
 */
export function ApiKeysCard({
  addon,
  currentUserId,
  requireStepUp = (action) => action(""),
}: {
  addon: ApiAddonStatus;
  currentUserId?: string;
  requireStepUp?: <T>(action: (reauthToken: string) => Promise<T>) => Promise<T>;
}) {
  const api = useDeveloperApi();
  const qc = useQueryClient();
  const members = useWorkspaceMembers();
  const [createOpen, setCreateOpen] = useState(false);
  // The full key lives only here, and only until the reveal dialog closes.
  const [revealed, setRevealed] = useState<{ key: string; title: string } | null>(null);
  const [rotating, setRotating] = useState<ApiKeyView | null>(null);
  const [grace, setGrace] = useState<RotationGraceHours>(24);
  const [revoking, setRevoking] = useState<ApiKeyView | null>(null);
  const [reason, setReason] = useState("");

  const keys = useQuery({ queryKey: API_KEYS_QUERY_KEY, queryFn: api.listKeys });
  const refresh = () => qc.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY });

  const create = useMutation({
    mutationFn: (input: CreateApiKeyInput) =>
      input.type === "live" ? requireStepUp((token) => api.createKey(input, token)) : api.createKey(input),
    onSuccess: (res) => {
      setCreateOpen(false);
      setRevealed({ key: res.data.key, title: `API key created: ${res.data.name}` });
      void refresh();
    },
  });

  const rotate = useMutation({
    mutationFn: ({ k, hours }: { k: ApiKeyView; hours: RotationGraceHours }) =>
      k.type === "live" ? requireStepUp((token) => api.rotateKey(k.id, hours, token)) : api.rotateKey(k.id, hours),
    onSuccess: (res) => {
      setRotating(null);
      setRevealed({ key: res.data.replacement.key, title: `New key for ${res.data.replacement.name}` });
      void refresh();
    },
  });

  const revoke = useMutation({
    mutationFn: ({ k, why }: { k: ApiKeyView; why: string }) => api.revokeKey(k.id, why),
    onSuccess: () => {
      setRevoking(null);
      setReason("");
      void refresh();
    },
  });

  const creatorName = (userId: string | null) => {
    if (!userId) return "—";
    if (userId === currentUserId) return "You";
    const m = members.data?.data.find((x) => x.userId === userId);
    return m ? (m.fullName ?? m.email) : "Former member";
  };

  const list = keys.data?.data ?? [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" aria-hidden />
            <CardTitle>API keys</CardTitle>
          </div>
          <Button size="sm" onClick={() => setCreateOpen(true)} disabled={!addon.canCreateTestKeys}>
            Create key
          </Button>
        </div>
        <CardDescription>
          Keys expire after at most 90 days. Rotate a key before it expires; keys expiring within {KEY_EXPIRY_WARNING_DAYS} days are highlighted.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {keys.isLoading ? (
          <Skeleton className="h-24 w-full" />
        ) : keys.isError ? (
          <Alert variant="error">{formatQueryError(keys.error, "Could not load API keys.")}</Alert>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">No keys yet. Create a test key to try the API with sample data.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Key</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Scopes</th>
                  <th className="py-2 pr-3">Last used</th>
                  <th className="py-2 pr-3">Expires in</th>
                  <th className="py-2 pr-3">Created by</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {list.map((k) => {
                  const usable = k.status === "active" || k.status === "grace";
                  return (
                    <tr key={k.id} className="border-t border-border align-top">
                      <td className="py-2 pr-3 font-medium">{k.name}</td>
                      <td className="py-2 pr-3 font-mono text-xs">{k.masked_key}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={k.type === "live" ? "info" : "muted"}>{k.type === "live" ? "Live" : "Test"}</Badge>
                      </td>
                      <td className="py-2 pr-3 text-xs">{k.scopes.join(", ")}</td>
                      <td className="py-2 pr-3 text-xs">{formatDate(k.last_used_at)}</td>
                      <td className="py-2 pr-3">
                        <ExpiresIn k={k} />
                      </td>
                      <td className="py-2 pr-3 text-xs">{creatorName(k.created_by)}</td>
                      <td className="py-2 pr-3">
                        <Badge tone={STATUS_TONE[k.status]}>{STATUS_LABEL[k.status]}</Badge>
                        {k.status === "suspended" && k.suspended_reason ? (
                          <div className="mt-1 max-w-[14rem] text-xs text-muted-foreground">{k.suspended_reason}. Contact support to restore it.</div>
                        ) : null}
                      </td>
                      <td className="py-2 text-right">
                        {usable ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" onClick={() => setRotating(k)} aria-label={`Rotate ${k.name}`}>
                              Rotate
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setRevoking(k)} aria-label={`Revoke ${k.name}`}>
                              Revoke
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      <CreateKeyDialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          create.reset();
        }}
        onSubmit={(input) => create.mutate(input)}
        submitting={create.isPending}
        error={create.isError && !isStepUpCancelled(create.error) ? formatQueryError(create.error, "Could not create the key.") : null}
        canCreateLiveKeys={addon.canCreateLiveKeys}
        liveKeyBlock={addon.liveKeyBlock}
        suggestedIp={keys.data?.your_ip ?? null}
      />

      <NewKeyDialog apiKey={revealed?.key ?? null} title={revealed?.title ?? ""} onClose={() => setRevealed(null)} />

      <Dialog open={rotating !== null} onClose={() => setRotating(null)} title={`Rotate ${rotating?.name ?? "key"}`}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            A new key with the same settings replaces this one. Choose how long the old key keeps working while you switch.
          </p>
          <Select value={String(grace)} onChange={(e) => setGrace(Number(e.target.value) as RotationGraceHours)} aria-label="Grace period">
            {ROTATION_GRACE_HOURS.map((g) => (
              <option key={g.hours} value={g.hours}>
                {g.label}
              </option>
            ))}
          </Select>
          {rotate.isError && !isStepUpCancelled(rotate.error) ? <Alert variant="error">{formatQueryError(rotate.error, "Could not rotate the key.")}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRotating(null)}>
              Cancel
            </Button>
            <Button onClick={() => rotating && rotate.mutate({ k: rotating, hours: grace })} disabled={rotate.isPending}>
              {rotate.isPending ? "Rotating…" : "Rotate key"}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={revoking !== null} onClose={() => setRevoking(null)} title={`Revoke ${revoking?.name ?? "key"}`}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">The key stops working immediately. This can&apos;t be undone.</p>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Reason</span>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Leaked in a log file" />
          </label>
          {revoke.isError ? <Alert variant="error">{formatQueryError(revoke.error, "Could not revoke the key.")}</Alert> : null}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRevoking(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => revoking && revoke.mutate({ k: revoking, why: reason.trim() })}
              disabled={!reason.trim() || revoke.isPending}
            >
              {revoke.isPending ? "Revoking…" : "Revoke key"}
            </Button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}
