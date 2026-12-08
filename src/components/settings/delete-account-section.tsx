"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAccountDeletion,
  useCancelAccountDeletion,
  useRequestAccountDeletion,
} from "@/lib/account-deletion";
import { formatQueryError } from "@/lib/api-client";
import { useAuthAdapter } from "@/lib/auth";

/** Settings → Account: delete the account now, or ask Skout to review it when you own a workspace. */
export function DeleteAccountSection() {
  const router = useRouter();
  const signOut = useAuthAdapter().useSignOut();
  const status = useAccountDeletion();
  const request = useRequestAccountDeletion();
  const cancel = useCancelAccountDeletion();
  const [confirmText, setConfirmText] = useState("");
  const [reason, setReason] = useState("");
  const submitting = useRef(false);

  const state = status.data;
  const open = state?.openRequest ?? null;
  const immediate = state?.mode === "immediate";

  async function submit() {
    if (submitting.current || request.isPending) return;
    submitting.current = true;
    const trimmed = reason.trim();
    try {
      const result = await request.mutateAsync({ confirm: "DELETE", ...(trimmed ? { reason: trimmed } : {}) });
      setConfirmText("");
      setReason("");
      if (result.status === "completed") {
        // The API already cleared the auth cookies; drop local auth state too.
        await signOut();
        router.replace("/sign-in");
      }
    } catch {
      // Surfaced through request.error below.
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Trash2 className="h-4 w-4" />
          Delete account
        </CardTitle>
        <CardDescription>Permanently delete your Skout account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.isPending && <Skeleton className="h-16 w-full" data-testid="deletion-loading" />}
        {status.isError && (
          <Alert variant="error" onRetry={() => status.refetch()}>
            {formatQueryError(status.error, "Could not load your account deletion status.")}
          </Alert>
        )}

        {state && open && (
          <div className="space-y-3">
            <p className="text-sm">
              {open.status === "approved"
                ? `Your account will be deleted on or after ${open.executeAfter ? new Date(open.executeAfter).toLocaleDateString() : "the scheduled date"}`
                : "Waiting for Skout review"}
            </p>
            {open.status === "approved" && (
              <p className="text-sm text-muted-foreground">
                Ownership of your workspaces has already moved to a teammate; cancelling won&apos;t move it back.
              </p>
            )}
            <Button type="button" variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              {cancel.isPending && <Loader2 className="animate-spin" />}
              Cancel deletion request
            </Button>
          </div>
        )}

        {state && !open && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (confirmText === "DELETE") void submit();
            }}
          >
            {immediate ? (
              <p className="text-sm text-muted-foreground">
                Your account and personal data will be deleted right away. Workspace data you created stays with your team.
              </p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Because you own a workspace, Skout will review this request and hand the workspace to a teammate or close it.
                </p>
                <ul className="list-disc pl-5 text-sm">
                  {state.ownedWorkspaces.map((w) => (
                    <li key={w.workspaceId}>
                      <span className="font-medium">{w.name}</span>{" "}
                      <span className="text-muted-foreground">
                        ({w.memberCount} {w.memberCount === 1 ? "member" : "members"})
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="delete-account-reason" className="text-sm font-medium">
                Why are you leaving? (optional)
              </label>
              <textarea
                id="delete-account-reason"
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="delete-account-confirm" className="text-sm font-medium">
                Type DELETE to confirm
              </label>
              <Input
                id="delete-account-confirm"
                autoComplete="off"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
              />
            </div>
            <Button type="submit" variant="destructive" disabled={confirmText !== "DELETE" || request.isPending}>
              {request.isPending && <Loader2 className="animate-spin" />}
              {immediate ? "Delete my account" : "Send request"}
            </Button>
          </form>
        )}

        {request.isError && (
          <Alert variant="error">{formatQueryError(request.error, "Could not process your request.")}</Alert>
        )}
        {cancel.isError && (
          <Alert variant="error">{formatQueryError(cancel.error, "Could not cancel the request.")}</Alert>
        )}
      </CardContent>
    </Card>
  );
}
