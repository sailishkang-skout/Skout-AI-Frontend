"use client";

/** R13.2 — auto-route AI drafts by score/segment. When enabled, a freshly generated draft whose
 * prospect clears the ICP-score and confidence thresholds (and isn't on an "always review" list)
 * is approved automatically instead of waiting in the review queue. Auto-approved drafts still
 * show in the queue, tagged, so nothing sends silently-unseen. */

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Loader2, ShieldCheck, Zap } from "lucide-react";
import { GuideLink } from "@/components/guides/guide-link";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { formatQueryError, useAuthReady } from "@/lib/api-client";
import { useDraftAutoApproveApi } from "@/lib/draft-auto-approve";
import { useEnrichmentApi } from "@/lib/enrichment";
import { cn } from "@/lib/utils";
import { useWorkspaceRole } from "@/lib/workspace-role";
import type { DraftAutoApproveSettings } from "@/types/api";

interface Form {
  enabled: boolean;
  minIcpScore: string;
  minConfidence: string;
  alwaysReview: string[];
}

function toForm(s: DraftAutoApproveSettings): Form {
  return {
    enabled: s.enabled,
    minIcpScore: s.minIcpScore != null ? String(s.minIcpScore) : "",
    minConfidence: s.minConfidence != null ? String(Math.round(s.minConfidence * 100)) : "",
    alwaysReview: [...(s.alwaysReviewListIds ?? [])].sort(),
  };
}

/** What is wrong with a threshold, or null. Blank is allowed only while auto-approve is off. */
function thresholdError(value: string, required: boolean): string | null {
  const text = value.trim();
  if (!text) return required ? "Needed to turn auto-approve on." : null;
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 && n <= 100 ? null : "Enter a whole number from 0 to 100.";
}

const same = (a: Form, b: Form) => JSON.stringify(a) === JSON.stringify(b);

export default function DraftAutoApprovePage() {
  const authReady = useAuthReady();
  const api = useDraftAutoApproveApi();
  const enrichmentApi = useEnrichmentApi();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const { role, canDelete: isAdmin } = useWorkspaceRole();
  const [edited, setEdited] = useState<Form | null>(null);
  const [listSearch, setListSearch] = useState("");

  const settings = useQuery({ queryKey: ["draft-auto-approve"], queryFn: api.get, enabled: authReady });
  const lists = useQuery({ queryKey: ["lists"], queryFn: enrichmentApi.listLists, enabled: authReady });

  const saved = useMemo(() => (settings.data ? toForm(settings.data.data) : null), [settings.data]);
  const form = edited ?? saved;
  const dirty = Boolean(edited && saved && !same(edited, saved));
  const patch = (next: Partial<Form>) => form && setEdited({ ...form, ...next });

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: (f: Form) =>
      api.update({
        enabled: f.enabled,
        minIcpScore: f.minIcpScore.trim() ? Number(f.minIcpScore) : null,
        minConfidence: f.minConfidence.trim() ? Number(f.minConfidence) / 100 : null,
        alwaysReviewListIds: f.alwaysReview,
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(["draft-auto-approve"], res);
      setEdited(null);
      toast.success(res.data.enabled ? "Auto-approve is on." : "Auto-approve is off.", "Settings saved");
    },
  });

  const allLists = lists.data?.data ?? [];
  const shownLists = allLists.filter((l) => l.name.toLowerCase().includes(listSearch.trim().toLowerCase()));

  if (settings.isError) {
    return (
      <PageShell width="wide" data-testid="page-draft-auto-approve">
        <PageHeader title="AI draft auto-approve" />
        <Alert variant="error" onRetry={() => settings.refetch()}>
          {formatQueryError(settings.error, "Could not load settings.")}
        </Alert>
      </PageShell>
    );
  }

  const icpError = form && thresholdError(form.minIcpScore, form.enabled);
  const confidenceError = form && thresholdError(form.minConfidence, form.enabled);
  const invalid = Boolean(icpError || confidenceError);
  // Only a known non-admin is locked out; the API refuses them either way.
  const readOnly = role !== undefined && !isAdmin;
  const excluded = form ? form.alwaysReview.length : 0;
  const exception = excluded ? `, unless the prospect is on ${excluded === 1 ? "the list" : `one of the ${excluded} lists`} you always review` : "";
  const rule = form && !invalid && form.minIcpScore.trim() && form.minConfidence.trim()
    ? `a draft is approved without review when the prospect's ICP score is ${form.minIcpScore.trim()} or higher and the draft's confidence is ${form.minConfidence.trim()}% or higher${exception}. Every other draft waits for a person.`
    : null;

  const onSave = async () => {
    if (!form || invalid) return;
    if (form.enabled && !saved?.enabled) {
      const ok = await confirm({
        title: "Turn on auto-approve?",
        description: `From now on, ${rule}`,
        confirmLabel: "Turn on",
      });
      if (ok === null) return;
    }
    save.mutate(form);
  };

  return (
    <PageShell width="wide" data-testid="page-draft-auto-approve">
      <PageHeader
        title="AI draft auto-approve"
        description="Skip the review queue for high-confidence drafts to your best-fit prospects. Everything else keeps waiting for a human."
        actions={<GuideLink slug="draft-auto-approve" label="Auto-approve guide" />}
      />

      {readOnly && <Alert>Only workspace owners and admins can change these settings.</Alert>}

      {!form ? (
        <div className="space-y-4" data-testid="auto-approve-loading">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      ) : (
        <form
          className="space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void onSave();
          }}
        >
          <Card className={cn(form.enabled && "border-success/40")}>
            <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 gap-4">
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                    form.enabled ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"
                  )}
                >
                  {form.enabled ? <Zap className="h-5 w-5" aria-hidden /> : <ShieldCheck className="h-5 w-5" aria-hidden />}
                </span>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">Auto-approve is {form.enabled ? "on" : "off"}</h2>
                    {dirty && <Badge tone="warning">Not saved yet</Badge>}
                  </div>
                  <p className="max-w-3xl text-sm text-muted-foreground" data-testid="auto-approve-summary">
                    {!form.enabled
                      ? `Every AI draft waits in the review queue until a person approves it.${rule ? ` If you turn it on, ${rule}` : ""}`
                      : rule
                        ? `${rule.charAt(0).toUpperCase()}${rule.slice(1)}`
                        : "Set both minimums below. Nothing is approved automatically until they are saved."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.enabled}
                aria-label="Auto-approve"
                disabled={readOnly || save.isPending}
                onClick={() => patch({ enabled: !form.enabled })}
                className={cn(
                  "relative h-7 w-12 shrink-0 rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
                  form.enabled ? "border-transparent bg-primary" : "border-border-strong bg-muted"
                )}
              >
                <span
                  className={cn(
                    "absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full shadow transition-[left]",
                    form.enabled ? "left-6 bg-primary-foreground" : "left-0.5 bg-card ring-1 ring-border-strong"
                  )}
                />
              </button>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">What a draft needs</CardTitle>
                <CardDescription>A draft must reach both minimums. A draft with no score never passes.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <ThresholdField
                  id="min-icp"
                  label="Minimum ICP score"
                  hint="How well the prospect fits your ideal customer profile."
                  value={form.minIcpScore}
                  error={icpError}
                  disabled={readOnly}
                  placeholder="80"
                  onChange={(minIcpScore) => patch({ minIcpScore })}
                />
                <ThresholdField
                  id="min-confidence"
                  label="Minimum draft confidence"
                  hint="How sure the AI is about the draft it wrote."
                  suffix="%"
                  value={form.minConfidence}
                  error={confidenceError}
                  disabled={readOnly}
                  placeholder="75"
                  onChange={(minConfidence) => patch({ minConfidence })}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Always review these lists</CardTitle>
                <CardDescription>Drafts to prospects on these lists always wait for a person, no matter the score.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {lists.isLoading ? (
                  <Skeleton className="h-40 w-full" />
                ) : lists.isError ? (
                  <Alert variant="warning" onRetry={() => lists.refetch()}>
                    {formatQueryError(lists.error, "Could not load lists.")}
                  </Alert>
                ) : allLists.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No lists yet.</p>
                ) : (
                  <>
                    {allLists.length > 8 && <SearchField onSearch={setListSearch} placeholder="Search lists" />}
                    <div className="custom-scrollbar max-h-56 space-y-0.5 overflow-y-auto rounded-md border p-1.5">
                      {shownLists.map((l) => (
                        <label key={l.id} className="flex items-center gap-2.5 rounded px-2 py-1.5 text-sm hover:bg-accent">
                          <input
                            type="checkbox"
                            checked={form.alwaysReview.includes(l.id)}
                            disabled={readOnly}
                            onChange={(e) =>
                              patch({
                                alwaysReview: (e.target.checked
                                  ? [...form.alwaysReview, l.id]
                                  : form.alwaysReview.filter((id) => id !== l.id)
                                ).sort(),
                              })
                            }
                          />
                          <span className="min-w-0 truncate">{l.name}</span>
                        </label>
                      ))}
                      {shownLists.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">No lists match.</p>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {excluded === 0 ? "No lists chosen." : `${excluded} ${excluded === 1 ? "list" : "lists"} chosen.`}
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          {save.isError && <Alert variant="error">{formatQueryError(save.error, "Could not save settings.")}</Alert>}

          <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-3 border-t bg-background px-1 py-3">
            <Button type="submit" disabled={readOnly || !dirty || invalid || save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />}
              Save settings
            </Button>
            {dirty && (
              <Button type="button" variant="ghost" disabled={save.isPending} onClick={() => { setEdited(null); save.reset(); }}>
                Discard changes
              </Button>
            )}
            <p className="text-sm text-muted-foreground" role="status">
              {dirty ? (invalid ? "Fix the fields above to save." : "You have unsaved changes.") : ""}
            </p>
            <Link href="/ai/review" className="ml-auto text-sm font-medium text-primary underline-offset-4 hover:underline">
              View review queue
            </Link>
          </div>
        </form>
      )}
    </PageShell>
  );
}

function ThresholdField({
  id,
  label,
  hint,
  suffix,
  value,
  error,
  disabled,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  suffix?: string;
  value: string;
  error: string | null;
  disabled: boolean;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          step={1}
          className="max-w-[8rem]"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-hint`}
          onChange={(e) => onChange(e.target.value)}
        />
        <span className="text-sm text-muted-foreground">{suffix ?? "out of 100"}</span>
      </div>
      <p id={`${id}-hint`} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
        {error ?? hint}
      </p>
    </div>
  );
}
