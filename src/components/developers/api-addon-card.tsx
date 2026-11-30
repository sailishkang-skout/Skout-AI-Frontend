"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CodeXml } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatQueryError } from "@/lib/api-client";
import { PUBLIC_API_TERMS_URL, useDeveloperApi, type ApiAddonStatus } from "@/lib/developer-api";

export const API_ADDON_QUERY_KEY = ["developer", "api-addon"] as const;

/**
 * PAPI-080 (UI-1): enable the API add-on. Everyone sees the status; only the Owner sees the terms
 * checkbox and the enable button (ADD-2). The add-on is free; calls use Data Credits.
 */
export function ApiAddonCard({ status, isOwner }: { status: ApiAddonStatus; isOwner: boolean }) {
  const api = useDeveloperApi();
  const qc = useQueryClient();
  const [accepted, setAccepted] = useState(false);

  const enable = useMutation({
    mutationFn: () => api.enableAddon(status.currentTermsVersion),
    onSuccess: (next) => qc.setQueryData(API_ADDON_QUERY_KEY, next),
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <CodeXml className="h-5 w-5 text-primary" aria-hidden />
            <CardTitle>API add-on</CardTitle>
          </div>
          {status.enabled ? <Badge tone="success">Enabled</Badge> : <Badge tone="muted">Off</Badge>}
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
        ) : isOwner ? (
          <>
            {status.disabledReason ? <Alert variant="warning">The add-on was turned off: {status.disabledReason}</Alert> : null}
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              <span>
                I accept the{" "}
                <a href={PUBLIC_API_TERMS_URL} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">
                  Skout API terms and acceptable use policy
                </a>{" "}
                (version {status.currentTermsVersion}) on behalf of this workspace.
              </span>
            </label>
            {enable.isError ? <Alert variant="error">{formatQueryError(enable.error, "Could not enable the API add-on. Please try again.")}</Alert> : null}
            <Button onClick={() => enable.mutate()} disabled={!accepted || enable.isPending}>
              {enable.isPending ? "Enabling…" : "Enable API add-on"}
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Only the workspace owner can enable the API add-on. Ask your owner to turn it on.</p>
        )}
      </CardContent>
    </Card>
  );
}
