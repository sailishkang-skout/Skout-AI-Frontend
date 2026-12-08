"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, LogOut, Mail, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm";
import { Input } from "@/components/ui/input";
import { Pagination, useClientPage } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { DeleteAccountSection } from "@/components/settings/delete-account-section";
import { formatQueryError, getApiBase, useAuthReady } from "@/lib/api-client";
import { useAccountApi, type AuthSession } from "@/lib/account";
import { useProfile } from "@/lib/profile";

const SESSIONS_PER_PAGE = 8;

/** The existing forgot-password flow; it always answers the same, whether or not the email exists. */
async function sendResetLink(email: string) {
  const res = await fetch(`${getApiBase()}/api/v1/auth/password/forgot`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new Error("We couldn't send the email. Please try again in a few minutes.");
}

/** For someone who forgot the current password, or signed up without one. */
function ResetLink() {
  const confirm = useConfirm();
  const { data: profile } = useProfile();
  const reset = useMutation({ mutationFn: sendResetLink });
  if (!profile) return null;
  return (
    <div className="space-y-2 border-t pt-4">
      <p className="text-sm text-muted-foreground">
        {profile.hasPassword ? "Forgot your current password?" : "You sign in without a password. We can email you a link to set one."}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={reset.isPending || reset.isSuccess}
        onClick={async () => {
          const ok = await confirm({
            title: "Email a reset link?",
            description: `We'll send it to ${profile.email}. Using the link signs you out on your devices.`,
            confirmLabel: "Send link",
          });
          if (ok !== null) reset.mutate(profile.email);
        }}
      >
        {reset.isPending ? <Loader2 className="animate-spin" /> : <Mail />}
        {profile.hasPassword ? "Email me a reset link" : "Email me a link to set one"}
      </Button>
      {reset.isSuccess && (
        <p role="status" className="text-sm text-success">
          Check {profile.email} for the link.
        </p>
      )}
      {reset.isError && (
        <p role="alert" className="text-sm text-destructive">
          {reset.error.message}
        </p>
      )}
    </div>
  );
}

/** This device first, then the most recently used. */
function sortSessions(sessions: AuthSession[]): AuthSession[] {
  return [...sessions].sort(
    (a, b) => Number(b.isCurrent) - Number(a.isCurrent) || Date.parse(b.lastUsedAt) - Date.parse(a.lastUsedAt)
  );
}

const SESSIONS_QUERY_KEY = ["auth", "sessions"] as const;

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * AUTH-FE-13 — account/security page: change password (revokes other sessions) and active
 * sessions with per-device sign-out. The user-menu half of FE-13 is components/auth/user-menu.tsx.
 */
export default function AccountSecurityPage() {
  const authReady = useAuthReady();
  const accountApi = useAccountApi();
  const queryClient = useQueryClient();

  const sessions = useQuery({
    queryKey: SESSIONS_QUERY_KEY,
    queryFn: accountApi.getSessions,
    enabled: authReady,
  });

  const revokeMut = useMutation({
    mutationFn: (id: string) => accountApi.revokeSession(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY }),
  });

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);

  const changePasswordMut = useMutation({
    mutationFn: () => accountApi.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    },
  });

  const confirm = useConfirm();
  const rows = useMemo(() => sortSessions(sessions.data?.data.sessions ?? []), [sessions.data]);
  const paged = useClientPage(rows, SESSIONS_PER_PAGE);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Password & sessions"
        description="Manage your password and see where you're signed in."
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4" />
            Change password
          </CardTitle>
          <CardDescription>Changing your password signs out every other device.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              changePasswordMut.mutate();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="current-password" className="text-sm font-medium">
                Current password
              </label>
              <Input
                id="current-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-password" className="text-sm font-medium">
                New password
              </label>
              <Input
                id="new-password"
                type={showPasswords ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">At least 10 characters.</p>
            </div>

            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showPasswords ? "Hide" : "Show"} passwords
            </button>

            {changePasswordMut.isError && (
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {formatQueryError(changePasswordMut.error, "Could not change your password.")}
              </p>
            )}
            {changePasswordMut.isSuccess && (
              <p role="status" className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
                Password updated. Other devices have been signed out.
              </p>
            )}

            <Button
              type="submit"
              className="w-fit"
              disabled={changePasswordMut.isPending || newPassword.length < 10 || !currentPassword}
            >
              {changePasswordMut.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Updating…
                </>
              ) : (
                "Update password"
              )}
            </Button>
          </form>
          <div className="mt-5">
            <ResetLink />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MonitorSmartphone className="h-4 w-4" />
            Active sessions
          </CardTitle>
          <CardDescription>
            Everywhere you&apos;re currently signed in{rows.length > 1 ? `: ${rows.length.toLocaleString()} sessions` : ""}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sessions.isPending && (
            <div className="space-y-3" data-testid="sessions-loading">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}
          {sessions.isError && (
            <Alert variant="error" onRetry={() => sessions.refetch()}>
              {formatQueryError(sessions.error, "Could not load your sessions.")}
            </Alert>
          )}
          {sessions.isSuccess && rows.length === 0 && (
            <p className="text-sm text-muted-foreground">No active sessions found.</p>
          )}
          {revokeMut.isError && (
            <Alert variant="error" className="mb-3">
              {formatQueryError(revokeMut.error, "Could not sign that device out.")}
            </Alert>
          )}
          <ul className="divide-y">
            {paged.pageRows.map((session) => (
              <li key={session.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {session.isCurrent ? "This device" : "Another device"}
                    {session.isCurrent && <Badge tone="success">Current</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Signed in {formatTimestamp(session.createdAt)} · last active{" "}
                    {formatTimestamp(session.lastUsedAt)}
                  </p>
                </div>
                {!session.isCurrent && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={revokeMut.isPending && revokeMut.variables === session.id}
                    onClick={async () => {
                      const ok = await confirm({
                        title: "Sign this device out?",
                        description: `It was last active ${formatTimestamp(session.lastUsedAt)}. It will have to sign in again.`,
                        confirmLabel: "Sign out",
                        destructive: true,
                      });
                      if (ok !== null) revokeMut.mutate(session.id);
                    }}
                  >
                    <LogOut className="mr-1.5 h-3.5 w-3.5" />
                    Sign out
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <Pagination page={paged.page} pageSize={paged.pageSize} total={paged.total} onPageChange={paged.setPage} label="sessions" />
        </CardContent>
      </Card>
      </div>

      <div className="mt-4">
        <DeleteAccountSection />
      </div>
    </PageShell>
  );
}
