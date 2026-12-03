"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { attentionHref, type AttentionItem, REASON_LABELS, useProactiveApi } from "@/lib/proactive";

const TONE: Record<AttentionItem["reasonCode"], "danger" | "warning" | "success" | "info" | "muted"> = {
  meeting_requested: "success",
  reply_needs_response: "info",
  buying_signal: "info",
  risk_signal: "danger",
  email_bounced: "warning",
  possible_duplicate: "muted",
};

/** Phase D / N2 — what deserves attention now, highest first. */
export default function TodayPage() {
  const authReady = useAuthReady();
  const api = useProactiveApi();
  const qc = useQueryClient();
  const items = useQuery({ queryKey: ["attention"], queryFn: api.attention, enabled: authReady });
  const resolve = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "done" | "dismiss" | "snooze" }) => api.resolve(id, action),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["attention"] }),
  });
  const list = items.data?.data ?? [];

  return (
    <PageShell width="wide">
      <PageHeader title="Today" description="Replies, signals, risks and data problems worth your attention now, most important first." />
      {items.isError && <Alert variant="error">{formatQueryError(items.error, "Could not load your list.")}</Alert>}
      {resolve.isError && <Alert variant="error">{formatQueryError(resolve.error, "Could not update that item.")}</Alert>}
      <Card>
        <CardContent className="divide-y p-0">
          {items.isLoading ? (
            <p className="p-4 text-sm text-muted-foreground">Loading…</p>
          ) : list.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Nothing needs you right now.</p>
          ) : (
            list.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm" data-testid="attention-item">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge tone={TONE[item.reasonCode]}>{REASON_LABELS[item.reasonCode]}</Badge>
                  <Link href={attentionHref(item)} className="truncate font-medium hover:underline">
                    {item.title}
                  </Link>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" aria-label="Done" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: item.id, action: "done" })}>
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Snooze until tomorrow" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: item.id, action: "snooze" })}>
                    <Clock className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Dismiss" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: item.id, action: "dismiss" })}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </PageShell>
  );
}
