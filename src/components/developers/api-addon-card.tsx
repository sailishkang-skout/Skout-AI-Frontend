"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, CodeXml } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatQueryError } from "@/lib/api-client";
import { PUBLIC_API_TERMS_URL, useDeveloperApi, type ApiAddonRequest, type ApiAddonStatus } from "@/lib/developer-api";
import { isStepUpCancelled } from "@/hooks/use-step-up";

export const API_ADDON_QUERY_KEY = ["developer", "api-addon"] as const;

type Role = "owner" | "admin" | "member" | string | undefined;
type RequireStepUp = <T>(action: (reauthToken: string) => Promise<T>) => Promise<T>;

function TermsCheckbox({ version, checked, onChange }: { version: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        I accept the{" "}
        <a href={PUBLIC_API_TERMS_URL} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">
          Skout API terms and acceptable use policy
        </a>{" "}
        (version {version}) on behalf of this workspace.
      </span>
    </label>
  );
}

function requesterLabel(r: ApiAddonRequest, currentUserId?: string) {
  if (r.requested_by && r.requested_by === currentUserId) return "You";
  return r.requested_by_email ?? "A member";
}

/**
 * PAPI-080 (UI-1), with the approval flow: nobody in a workspace can switch the API on alone.
 * - Owner / Member: ask; the request goes to a workspace Admin.
 * - Admin: approve a pending request (accepting the API terms, after re-authenticating), or reject it
 *   with a reason; an Admin can also ask directly, which counts as their approval.
 * - Then Skout's team gives the final approval, which turns the add-on on.
 * The add-on is free; calls use Data Credits.
 */
export function ApiAddonCard({
  status,
  role,
  currentUserId,
  requireStepUp = (action) => action(""),
}: {
  status: ApiAddonStatus;
  role: Role;
  currentUserId?: string;
  requireStepUp?: RequireStepUp;
}) {
  const api = useDeveloperApi();
  const qc = useQueryClient();
  const [accepted, setAccepted] = useState(false);
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  // Owners approve too (ADD-2): a workspace with only its Owner must be able to get the add-on.
  const isAdmin = role === "owner" || role === "admin";
  const req = status.request;
  const open = req && (req.status === "pending_workspace_admin" || req.status === "pending_ops") ? req : null;
  const refresh = () => qc.invalidateQueries({ queryKey: API_ADDON_QUERY_KEY });

  const ask = useMutation({
    mutationFn: () =>
      isAdmin
        ? requireStepUp((token) => api.requestAddon({ note: note.trim() || undefined, termsVersion: status.currentTermsVersion }, token))
        : api.requestAddon({ note: note.trim() || undefined }),
    onSuccess: () => {
      setNote("");
      setAccepted(false);
      void refresh();
    },
  });
  const approve = useMutation({
    mutationFn: (id: string) => requireStepUp((token) => api.approveAddonRequest(id, status.currentTermsVersion, token)),
    onSuccess: () => {
      setAccepted(false);
      void refresh();
    },
  });
  const reject = useMutation({
    mutationFn: (id: string) => api.rejectAddonRequest(id, reason.trim()),
    onSuccess: () => {
      setRejecting(false);
      setReason("");
      void refresh();
    },
  });
  const errorOf = (m: { isError: boolean; error: unknown }, fallback: string) =>
    m.isError && !isStepUpCancelled(m.error) ? <Alert variant="error">{formatQueryError(m.error, fallback)}</Alert> : null;

  let badge = <Badge tone="muted">Off</Badge>;
  if (status.enabled) badge = <Badge tone="success">Enabled</Badge>;
  else if (open) badge = <Badge tone="warning">Pending approval</Badge>;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <CodeXml className="h-5 w-5 text-primary" aria-hidden />
            <CardTitle>API add-on</CardTitle>
          </div>
          {badge}
        </div>
        <CardDescription>
          Call Skout&apos;s people search, company and person lookup, email and phone find, email verification and lead
          scoring from your own systems. The add-on is free. Each call uses Data Credits from your workspace wallet, the
          same credits the app uses.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {status.enabled ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden />
            Enabled{status.enabledAt ? ` on ${new Date(status.enabledAt).toLocaleDateString()}` : ""}. Create an API key to make your first call.
          </p>
        ) : open?.status === "pending_ops" ? (
          <p className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="addon-pending-ops">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Approved by your workspace admin. Skout&apos;s team is doing a final check; you&apos;ll get an email when the API is switched on.
          </p>
        ) : open?.status === "pending_workspace_admin" ? (
          isAdmin ? (
            <div className="space-y-3" data-testid="addon-admin-review">
              <p className="text-sm">
                <span className="font-medium">{requesterLabel(open, currentUserId)}</span> asked to enable the API on{" "}
                {new Date(open.requested_at).toLocaleDateString()}.
              </p>
              {open.request_note ? <p className="rounded-md bg-muted p-3 text-sm italic">&ldquo;{open.request_note}&rdquo;</p> : null}
              {rejecting ? (
                <div className="space-y-2">
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Reason for rejecting</span>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="e.g. We don't need API access yet" />
                  </label>
                  {errorOf(reject, "Could not reject the request.")}
                  <div className="flex gap-2">
                    <Button variant="destructive" onClick={() => reject.mutate(open.id)} disabled={!reason.trim() || reject.isPending}>
                      {reject.isPending ? "Rejecting…" : "Reject request"}
                    </Button>
                    <Button variant="outline" onClick={() => setRejecting(false)}>
                      Back
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <TermsCheckbox version={status.currentTermsVersion} checked={accepted} onChange={setAccepted} />
                  {errorOf(approve, "Could not approve the request. Please try again.")}
                  <div className="flex gap-2">
                    <Button onClick={() => approve.mutate(open.id)} disabled={!accepted || approve.isPending}>
                      {approve.isPending ? "Approving…" : "Approve request"}
                    </Button>
                    <Button variant="outline" onClick={() => setRejecting(true)}>
                      Reject
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">You&apos;ll be asked for your password. Skout&apos;s team then does a final check before the API is switched on.</p>
                </>
              )}
            </div>
          ) : (
            <p className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="addon-pending-admin">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {requesterLabel(open, currentUserId) === "You" ? "You asked" : `${requesterLabel(open, currentUserId)} asked`} to enable the API. Waiting for a
              workspace owner or admin to approve.
            </p>
          )
        ) : (
          <div className="space-y-3">
            {status.disabledReason ? <Alert variant="warning">The add-on was turned off: {status.disabledReason}</Alert> : null}
            {req?.status === "rejected" ? (
              <Alert variant="warning">The last request was not approved{req.decision_note ? `: ${req.decision_note}` : "."}</Alert>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {isAdmin
                ? "As a workspace owner or admin, your request also accepts the API terms. Skout's team then does a final check before the API is switched on."
                : "Ask for the API add-on. A workspace owner or admin approves it first, then Skout's team does a final check."}
            </p>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">What will you use the API for? (optional)</span>
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="e.g. Enrich leads in our CRM" />
            </label>
            {isAdmin ? <TermsCheckbox version={status.currentTermsVersion} checked={accepted} onChange={setAccepted} /> : null}
            {errorOf(ask, "Could not send the request. Please try again.")}
            <Button onClick={() => ask.mutate()} disabled={(isAdmin && !accepted) || ask.isPending}>
              {ask.isPending ? "Sending…" : "Request API access"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
