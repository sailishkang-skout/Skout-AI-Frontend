"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Briefcase, CheckCircle2, ChevronDown, Clock, ExternalLink, Loader2, TrendingUp, UserCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { ApiError, formatQueryError, useAuthReady } from "@/lib/api-client";
import { formatCaptureDate, useResearchApi, type JobChange } from "@/lib/enrichment-research";
import { cn } from "@/lib/utils";
import { useWorkspaceRole } from "@/lib/workspace-role";
import { Pagination } from "./evidence-badge";

type Role = JobChange["from"];

const KIND_LABELS: Record<NonNullable<JobChange["kind"]>, string> = {
  new_company: "New company",
  new_role: "New role",
  left_company: "Left company",
};
const KIND_TONES: Record<NonNullable<JobChange["kind"]>, "info" | "success" | "warning"> = {
  new_company: "info",
  new_role: "success",
  left_company: "warning",
};

/** What kind of move it is; older APIs do not say, so it is read from the two roles. */
export function changeKind(change: Pick<JobChange, "kind" | "from" | "to">): NonNullable<JobChange["kind"]> {
  if (change.kind) return change.kind;
  const same = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  if (change.to.company && change.from.company && same(change.to.company, change.from.company)) return "new_role";
  return change.to.company ? "new_company" : "left_company";
}

/** One plain sentence about the change: the API's, or one built from the two roles. */
export function changeSummary(change: Pick<JobChange, "summary" | "fullName" | "kind" | "from" | "to">): string {
  if (change.summary) return change.summary;
  const who = change.fullName ?? "This person";
  const kind = changeKind(change);
  if (kind === "new_role") return `${who} has a new role at ${change.to.company}: ${change.from.title ?? "previous role"} → ${change.to.title ?? "new role"}.`;
  if (kind === "left_company") return `${who} no longer lists ${change.from.company ?? "their employer"} as a current employer.`;
  const joined = `${who} joined ${change.to.company}${change.to.title ? ` as ${change.to.title}` : ""}`;
  return change.from.company ? `${joined}, after ${roleLine(change.from)}.` : `${joined}. The previous employer was not captured.`;
}

const roleLine = (role: Role) => (role.title && role.company ? `${role.title} at ${role.company}` : role.company ?? role.title ?? "");

/** Company first (it is what moved), the title under it. */
function RoleCell({ role, now }: { role: Role; now?: boolean }) {
  if (!role.company && !role.title) return <span className="text-sm text-muted-foreground">Not captured</span>;
  return (
    <span className="block min-w-0">
      <span className={cn("block truncate text-sm", now ? "font-semibold" : "text-muted-foreground")} title={role.company ?? undefined}>
        {role.company ?? "Company not captured"}
      </span>
      <span className="block truncate text-xs text-muted-foreground" title={role.title ?? undefined}>
        {role.title ?? "Title not captured"}
      </span>
    </span>
  );
}

// Person, the role before, the role now, when, what to do. Below lg the line stacks.
const GRID = "lg:grid lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_1.25rem_minmax(0,1fr)_6.5rem_13rem] lg:items-center lg:gap-x-4";

/**
 * One detected job change on one line: who, where they were, where they are now, when, and the review action.
 * The sentence, how it was found and the LinkedIn link open from the arrow at the end of the line. `onReview` is omitted for people
 * who cannot mark it reviewed.
 */
export function JobChangeRow({ change, onReview, reviewing }: { change: JobChange; onReview?: () => void; reviewing?: boolean }) {
  const kind = changeKind(change);
  const name = change.fullName ?? "Unknown person";
  const [open, setOpen] = useState(false);
  const detailsId = `job-change-${change.id}`;
  return (
    <li>
      <div className={cn("flex flex-col gap-2 px-4 py-3", GRID)}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <Link href={`/enrichment/people/${change.prospectId}`} className="block truncate text-sm font-semibold underline-offset-4 hover:text-primary hover:underline">
              {name}
            </Link>
            <Badge tone={KIND_TONES[kind]} className="mt-0.5">
              {KIND_LABELS[kind]}
            </Badge>
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-2 pl-11 lg:contents">
          <RoleCell role={change.from} />
          <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-label="to" />
          <RoleCell role={change.to} now />
        </div>
        <div className="flex items-center justify-between gap-3 pl-11 lg:contents">
          <time dateTime={change.detectedAt} className="text-xs tabular-nums text-muted-foreground">
            {formatCaptureDate(change.detectedAt)}
          </time>
          <div className="flex items-center justify-end gap-1">
            {change.requiresReview ? (
              onReview ? (
                <Button size="sm" variant="outline" className="h-8 px-2.5" disabled={reviewing} onClick={onReview}>
                  {reviewing ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                  Mark reviewed
                </Button>
              ) : (
                <Badge tone="warning">Needs review</Badge>
              )
            ) : (
              <span className="text-xs text-muted-foreground">Reviewed {formatCaptureDate(change.reviewedAt)}</span>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="h-8 w-8 px-0 text-muted-foreground"
              aria-expanded={open}
              aria-controls={detailsId}
              aria-label={`Details for ${name}`}
              title="Details"
              onClick={() => setOpen((v) => !v)}
            >
              <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
            </Button>
          </div>
        </div>
      </div>
      <div id={detailsId} hidden={!open} className="px-4 pb-3 lg:pl-[3.75rem]">
        <div className="space-y-2 rounded-md bg-muted/40 p-3">
          <p className="text-sm">{changeSummary(change)}</p>
          {change.headline && <p className="text-xs text-muted-foreground">Headline: {change.headline}</p>}
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            {change.startedAt && (
              <div className="flex items-center gap-1">
                <dt className="sr-only">Started</dt>
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                <dd>In the new role since {change.startedAt}</dd>
              </div>
            )}
            <div className="flex items-center gap-1">
              <dt className="sr-only">How it was found</dt>
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <dd>
                {change.detectedBy === "work_history"
                  ? "Found in their LinkedIn work history (moved in the last 90 days)"
                  : "Found by comparing two captures of their profile"}
              </dd>
            </div>
            {change.sourceUrl && (
              <div className="flex items-center gap-1">
                <dt className="sr-only">Source</dt>
                <dd>
                  <a href={change.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                    LinkedIn profile <ExternalLink className="h-3 w-3" />
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </div>
      </div>
    </li>
  );
}

/** Job changes as one list with a single header line, instead of a card each. */
export function JobChangeList({
  changes,
  onReview,
  reviewingId,
}: {
  changes: JobChange[];
  onReview?: (id: string) => void;
  reviewingId?: string;
}) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className={cn("hidden border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground", GRID)} aria-hidden="true">
        <span className="pl-11">Person</span>
        <span>Before</span>
        <span />
        <span>Now</span>
        <span>Detected</span>
        <span />
      </div>
      <ul className="divide-y" aria-label="Job changes">
        {changes.map((change) => (
          <JobChangeRow
            key={change.id}
            change={change}
            reviewing={reviewingId === change.id}
            onReview={onReview ? () => onReview(change.id) : undefined}
          />
        ))}
      </ul>
    </div>
  );
}

const STATUS_TABS = [
  { value: "pending", label: "Needs review" },
  { value: "reviewed", label: "Reviewed" },
  { value: "all", label: "All" },
] as const;

export function JobChanges() {
  const api = useResearchApi();
  const authReady = useAuthReady();
  const queryClient = useQueryClient();
  const { hasPermission } = useWorkspaceRole();
  const [status, setStatus] = useState<"pending" | "reviewed" | "all">("pending");
  const [page, setPage] = useState(1);

  const feed = useQuery({
    queryKey: ["enrichment-research", "job-changes", status, page],
    queryFn: () => api.jobChanges({ status, page }),
    enabled: authReady,
    placeholderData: keepPreviousData,
  });
  const review = useMutation({
    mutationFn: (id: string) => api.reviewJobChange(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["enrichment-research"] }),
  });
  const forbidden = feed.error instanceof ApiError && feed.error.status === 403;
  const rows = feed.data?.jobChanges ?? [];
  const counts = feed.data?.counts;
  // Deduplicate job changes: keep only unique entries per person per detected time
  const seen = new Set<string>();
  const uniqueRows = rows.filter((change) => {
    const key = `${change.prospectId}-${new Date(change.detectedAt).getTime()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return (
    <PageShell width="wide">
      <PageHeader
        title="Job changes"
        description="People in your workspace who moved to a new company or a new role. Review each one before you update their sequences."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Needs review", value: counts?.pending, icon: <TrendingUp className="h-4 w-4 text-amber-600" aria-hidden="true" /> },
          { label: "Found in the last 7 days", value: counts?.lastSevenDays, icon: <Clock className="h-4 w-4 text-primary" aria-hidden="true" /> },
          { label: "Reviewed", value: counts?.reviewed, icon: <CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden="true" /> },
        ].map((tile) => (
          <Card key={tile.label}>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                {tile.icon}
                {tile.label}
              </div>
              <div className="mt-1 text-[2.125rem] tabular-nums font-serif font-normal leading-tight" aria-label={`${tile.label}: ${tile.value ?? "loading"}`}>
                {tile.value === undefined ? <Skeleton className="h-7 w-10" /> : tile.value.toLocaleString()}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div role="tablist" aria-label="Review status" className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={status === tab.value}
            onClick={() => {
              setStatus(tab.value);
              setPage(1);
            }}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
              status === tab.value ? "border-primary bg-primary/10 text-primary" : "border-input hover:bg-accent"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        A job change is a prompt to review the person. Skout does not message anyone or change a sequence enrollment because of one.
      </p>

      {review.isError && (
        <Alert variant="warning" dismissible>
          {formatQueryError(review.error, "Could not mark the change reviewed.")}
        </Alert>
      )}
      {feed.isError ? (
        <Alert variant={forbidden ? "warning" : "error"} onRetry={forbidden ? undefined : () => feed.refetch()}>
          {forbidden ? "You don't have permission to view enrichment data. Ask a workspace admin." : formatQueryError(feed.error, "Could not load job changes.")}
        </Alert>
      ) : feed.isLoading ? (
        <div className="space-y-2" aria-label="Loading job changes">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-lg" />
          ))}
        </div>
      ) : uniqueRows.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center">
            <p className="font-medium">{status === "pending" ? "Nothing to review" : "No job changes"}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              A job change appears when a profile is captured again with a different current company or role, or when the work
              history shows a move in the last 90 days.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <JobChangeList
            changes={uniqueRows}
            reviewingId={review.isPending ? review.variables : undefined}
            onReview={hasPermission("enrichment:capture") ? (id) => review.mutate(id) : undefined}
          />
          <Pagination page={feed.data!.page} pageSize={feed.data!.pageSize} total={feed.data!.total} onPage={setPage} />
        </div>
      )}
    </PageShell>
  );
}