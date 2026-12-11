"use client";

import { useConfirm } from "@/components/ui/confirm";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, Shield, Trash2, UserPlus, Users, X } from "lucide-react";
import { GuideLink } from "@/components/guides/guide-link";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useApiFetch, useAuthReady } from "@/lib/api-client";
import { useTeamApi, useWorkspaceMembers } from "@/lib/team";
import type { WorkspaceMember, WorkspaceRole } from "@/types/api";

const ROLE_ORDER: Record<WorkspaceRole, number> = { owner: 0, admin: 1, member: 2 };

function roleTone(role: WorkspaceRole) {
  if (role === "owner") return "warning" as const;
  if (role === "admin") return "info" as const;
  return "muted" as const;
}

function RoleIcon({ role }: { role: WorkspaceRole }) {
  if (role === "owner") return <Crown className="h-3 w-3" />;
  if (role === "admin") return <Shield className="h-3 w-3" />;
  return null;
}

export default function TeamPage() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const teamApi = useTeamApi();
  const fetchApi = useApiFetch();
  const authReady = useAuthReady();

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>("member");
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [lastAcceptUrl, setLastAcceptUrl] = useState<string | null>(null);
  const [lastEmailSent, setLastEmailSent] = useState(true);

  // Current user's role (to gate actions)
  const me = useQuery<{ role?: string }>({
    queryKey: ["me"],
    queryFn: () => fetchApi("/api/v1/me"),
    enabled: authReady,
    staleTime: 30_000,
  });
  const myRole = (me.data?.role ?? "member") as WorkspaceRole;
  const canManage = myRole === "owner" || myRole === "admin";

  const members = useWorkspaceMembers();
  const sortedMembers = members.data ? [...members.data.data].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]) : [];

  const invites = useQuery({
    queryKey: ["team", "invites"],
    queryFn: teamApi.listInvites,
    enabled: authReady && canManage,
    select: (r) => r.data,
  });

  const sendInvite = useMutation({
    mutationFn: () => teamApi.inviteMember(inviteEmail.trim(), inviteRole),
    onSuccess: (res) => {
      setInviteEmail("");
      setLastAcceptUrl(res.data.acceptUrl);
      setLastEmailSent(res.data.emailSent);
      setInviteSuccess(
        res.data.emailSent
          ? `Invite emailed to ${res.data.email}`
          : `Invite created for ${res.data.email} — ${res.data.emailError ?? "email was not sent"}; copy the link below`
      );
      setInviteError(null);
      queryClient.invalidateQueries({ queryKey: ["team"] });
    },
    onError: (err: Error) => {
      setInviteError(err.message);
      setLastAcceptUrl(null);
    },
  });

  const changeRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: WorkspaceRole }) =>
      teamApi.updateRole(userId, role),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team"] }),
  });

  const setEnrichmentRun = useMutation({
    mutationFn: ({ userId, allowed }: { userId: string; allowed: boolean }) => teamApi.setEnrichmentRun(userId, allowed),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["team", "members"] }),
  });

  const removeMember = useMutation({
    mutationFn: (userId: string) => teamApi.removeMember(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team"] }),
  });

  const transferOwnership = useMutation({
    mutationFn: (userId: string) => teamApi.transferOwnership(userId),
    onSuccess: () => {
      // The caller is now an admin: refresh their role as well as the member list.
      queryClient.invalidateQueries({ queryKey: ["me"] });
      queryClient.invalidateQueries({ queryKey: ["team"] });
    },
  });

  const revokeInvite = useMutation({
    mutationFn: (inviteId: string) => teamApi.revokeInvite(inviteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["team"] }),
  });

  return (
    <PageShell width="wide" data-testid="page-team">
      <PageHeader
        title="Team"
        description="Manage workspace members, roles, and pending invitations."
        actions={<GuideLink slug="team" label="Team guide" />}
      />

      {/* Invite form — owner/admin only */}
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <UserPlus className="h-4 w-4" />
              Invite a team member
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {inviteSuccess && (
              <Alert
                variant={lastEmailSent ? "success" : "warning"}
                title={lastEmailSent ? "Invitation sent" : "Invitation created"}
                dismissible
              >
                <p>{inviteSuccess}</p>
                {lastAcceptUrl && (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      readOnly
                      value={lastAcceptUrl}
                      className="min-w-0 flex-1 bg-background font-mono text-xs"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      onClick={() => {
                        void navigator.clipboard.writeText(lastAcceptUrl);
                      }}
                    >
                      Copy link
                    </Button>
                  </div>
                )}
              </Alert>
            )}
            {inviteError && (
              <Alert variant="error" title="Invite failed" dismissible>
                {inviteError}
              </Alert>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input
                type="email"
                placeholder="colleague@company.com"
                className="min-w-0 flex-1 bg-background"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && inviteEmail.trim() && sendInvite.mutate()}
              />
              <Select
                className="sm:w-36"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
                {myRole === "owner" && <option value="owner">Owner</option>}
              </Select>
              <Button
                onClick={() => sendInvite.mutate()}
                disabled={!inviteEmail.trim() || sendInvite.isPending}
                className="shrink-0"
              >
                Send invite
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              <strong>Member</strong> — full feature access, no team management.{" "}
              <strong>Admin</strong> — can also invite/remove members.{" "}
              <strong>Owner</strong> — full control including billing.
            </p>
          </CardContent>
        </Card>
      )}

      {transferOwnership.error && (
        <Alert variant="error" title="Could not transfer ownership" dismissible>
          {transferOwnership.error.message}
        </Alert>
      )}

      {/* Members list */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
            <Users className="h-4 w-4" />
            Members
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {members.isLoading ? (
            <div className="space-y-3 p-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-8 w-8 rounded-full" />
                  <div className="flex-1 space-y-1">
                    <Skeleton className="h-3 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                  <Skeleton className="h-5 w-14 rounded-full" />
                </div>
              ))}
            </div>
          ) : members.error ? (
            <div className="p-4">
              <Alert variant="error" title="Failed to load members" onRetry={() => members.refetch()}>
                Could not load team members. Please try again.
              </Alert>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {sortedMembers.map((member) => (
                <MemberRow
                  key={member.userId}
                  member={member}
                  myRole={myRole}
                  onChangeRole={(role) => changeRole.mutate({ userId: member.userId, role })}
                  onChangeRunEnrichment={(allowed) => setEnrichmentRun.mutate({ userId: member.userId, allowed })}
                  isChangingRunEnrichment={setEnrichmentRun.isPending && setEnrichmentRun.variables?.userId === member.userId}
                  onRemove={async () => {
                    // One click used to remove a teammate at once; ask first (they lose access and their seat).
                    const ok = await confirm({
                      title: `Remove ${member.fullName ?? member.email}?`,
                      description: "They lose access to this workspace right away.",
                      confirmLabel: "Remove",
                      destructive: true,
                    });
                    if (ok !== null) removeMember.mutate(member.userId);
                  }}
                  onMakeOwner={async () => {
                    const name = member.fullName ?? member.email;
                    const ok = await confirm({
                      title: `Make ${name} the owner?`,
                      description: `${name} becomes the owner. You become an admin.`,
                      confirmLabel: "Make owner",
                    });
                    if (ok !== null) transferOwnership.mutate(member.userId);
                  }}
                  isTransferring={transferOwnership.isPending}
                  isChangingRole={changeRole.isPending && changeRole.variables?.userId === member.userId}
                  isRemoving={removeMember.isPending && removeMember.variables === member.userId}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Pending invites — owner/admin only */}
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Pending invitations</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {invites.isLoading ? (
              <div className="p-4">
                <Skeleton className="h-10 w-full" />
              </div>
            ) : !invites.data?.length ? (
              <p className="p-4 text-sm text-muted-foreground">No pending invitations.</p>
            ) : (
              <ul className="divide-y divide-border">
                {invites.data.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{inv.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Expires {new Date(inv.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge tone={roleTone(inv.role)} className="capitalize">{inv.role}</Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => revokeInvite.mutate(inv.id)}
                        disabled={revokeInvite.isPending && revokeInvite.variables === inv.id}
                        title="Revoke invitation"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </PageShell>
  );
}

function MemberRow({
  member,
  myRole,
  onChangeRole,
  onChangeRunEnrichment,
  isChangingRunEnrichment,
  onRemove,
  onMakeOwner,
  isTransferring,
  isChangingRole,
  isRemoving,
}: {
  member: WorkspaceMember;
  myRole: WorkspaceRole;
  onChangeRole: (role: WorkspaceRole) => void;
  onChangeRunEnrichment: (allowed: boolean) => void;
  isChangingRunEnrichment: boolean;
  onRemove: () => void;
  onMakeOwner: () => void;
  isTransferring: boolean;
  isChangingRole: boolean;
  isRemoving: boolean;
}) {
  const canEdit = myRole === "owner" && member.role !== "owner";
  // Only to someone who can sign in; the API refuses an inactive or blocked account too.
  const canTransfer = myRole === "owner" && member.role !== "owner" && member.status !== "deactivated";
  const canRemove = (myRole === "owner" || myRole === "admin") && member.role !== "owner";
  // Owners and admins run through their own role; only a member's access can be switched here.
  const canChangeRun = (myRole === "owner" || myRole === "admin") && member.canChangeRunEnrichment === true;

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold uppercase text-muted-foreground">
        {(member.fullName ?? member.email)[0]}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{member.fullName ?? member.email}</p>
        {member.fullName && (
          <p className="truncate text-xs text-muted-foreground">{member.email}</p>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {canChangeRun ? (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Run workbook columns and push to a CRM. This spends Data Credits.">
            <input
              type="checkbox"
              checked={member.canRunEnrichment === true}
              disabled={isChangingRunEnrichment}
              onChange={(e) => onChangeRunEnrichment(e.target.checked)}
              aria-label={`Let ${member.fullName ?? member.email} run enrichment`}
            />
            Can run enrichment
          </label>
        ) : null}
        {canEdit ? (
          <Select
            className="h-7 w-28 text-xs"
            value={member.role}
            onChange={(e) => onChangeRole(e.target.value as WorkspaceRole)}
            disabled={isChangingRole}
          >
            <option value="admin">Admin</option>
            <option value="member">Member</option>
          </Select>
        ) : (
          <Badge tone={roleTone(member.role)} className="flex items-center gap-1 capitalize">
            <RoleIcon role={member.role} />
            {member.role}
          </Badge>
        )}
        {canTransfer && (
          <Button
            variant="outline"
            size="sm"
            onClick={onMakeOwner}
            disabled={isTransferring}
            aria-label={`Make ${member.fullName ?? member.email} owner`}
          >
            Make owner
          </Button>
        )}
        {canRemove && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            disabled={isRemoving}
            title="Remove member"
            aria-label={`Remove ${member.fullName ?? member.email}`}
            className="text-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </li>
  );
}
