"use client";

import dynamic from "next/dynamic";
import { ChartLoading } from "@/components/ui/chart-loading";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Loader2, Mail, Phone, RefreshCw, Search as SearchIcon, UserPlus, Zap } from "lucide-react";
import { JobDetailSheet } from "@/components/enrichment/job-detail-sheet";
import { handleCreditsError, useCreditGuard, useCreditsModal } from "@/components/credits/insufficient-credits-modal";
import { GuideLink } from "@/components/guides/guide-link";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge, statusTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, useAuthReady } from "@/lib/api-client";
import {
  useEnrichmentApi,
  syncCreditsAfterEnrich,
  JOBS_QUERY_KEY,
  refreshCredits,
  createOptimisticJobId,
  prependOptimisticJob,
  removeJobFromCache,
  upsertJobFromEnrichResponse,
} from "@/lib/enrichment";
import { formatJobTime, resultValue, shortId, verificationSourceLine } from "@/lib/enrichment-display";
import { Skeleton } from "@/components/ui/skeleton";
import { useRedirectToIcpSetup } from "@/lib/icp";
import { cn } from "@/lib/utils";
import type { ActivationRecord, EnrichField, EnrichmentJob, FieldResult } from "@/types/api";

const PROSPECTS_PAGE_SIZE = 6;

/** What the picker shows for a workspace prospect, read from its saved snapshot. */
function prospectFacts(p: ActivationRecord) {
  const s = p.snapshot as Record<string, unknown>;
  const str = (k: string) => (typeof s[k] === "string" && (s[k] as string).trim() ? (s[k] as string).trim() : undefined);
  return {
    name: str("fullName") ?? ([str("firstName"), str("lastName")].filter(Boolean).join(" ") || undefined),
    title: str("title"),
    company: str("companyName") ?? str("companyDomain"),
    domain: str("companyDomain"),
    email: str("email"),
    linkedinUrl: str("linkedinUrl"),
  };
}

// Recharts is heavy; load it after the page itself is usable.
const EnrichmentSuccessChart = dynamic(() => import("@/components/enrichment/enrichment-success-chart").then((m) => m.EnrichmentSuccessChart), {
  ssr: false,
  loading: () => <ChartLoading className="h-[460px]" />,
});

const JOBS_PAGE_SIZE = 8;

const ALL_FIELDS: { id: EnrichField; label: string; hint?: string }[] = [
  { id: "company", label: "Firmographics" },
  { id: "email", label: "Email finder" },
  { id: "validation", label: "Email verify" },
  { id: "phone", label: "Phone", hint: "score gate" },
];

export default function EnrichmentPage() {
  const queryClient = useQueryClient();
  const enrichmentApi = useEnrichmentApi();
  const authReady = useAuthReady();
  const router = useRouter();
  const searchParams = useSearchParams();
  const jobFromUrl = searchParams.get("job");
  const dateFromUrl = searchParams.get("date");
  const [picked, setPicked] = useState<ActivationRecord | null>(null);
  const [prospectQuery, setProspectQuery] = useState("");
  const [prospectsPage, setProspectsPage] = useState(1);
  const [fields, setFields] = useState<EnrichField[]>(["company", "email", "validation"]);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsDateFilter, setJobsDateFilter] = useState<string | null>(dateFromUrl);
  const { configured, isLoading: icpLoading, redirectToIcpSetup } = useRedirectToIcpSetup();
  const { showInsufficientCredits } = useCreditsModal();
  const requireCredits = useCreditGuard();

  useEffect(() => {
    if (jobFromUrl) setSelectedJobId(jobFromUrl);
  }, [jobFromUrl]);

  useEffect(() => {
    if (dateFromUrl) {
      document.getElementById("recent-jobs-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // Only run once on mount for a deep-linked date — not on every dateFromUrl identity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openJob = (jobId: string) => {
    setSelectedJobId(jobId);
    router.replace(`/enrichment?job=${encodeURIComponent(jobId)}`, { scroll: false });
  };

  const closeJob = () => {
    setSelectedJobId(null);
    router.replace("/enrichment", { scroll: false });
  };

  const efficiency = useQuery({
    queryKey: ["enrichment", "efficiency"],
    queryFn: enrichmentApi.getEfficiency,
    enabled: authReady,
  });

  const jobs = useQuery({
    queryKey: JOBS_QUERY_KEY,
    queryFn: enrichmentApi.listJobs,
    enabled: authReady,
    refetchInterval: (q) => {
      const hasActive = q.state.data?.data.some(
        (j: EnrichmentJob) => j.status === "running" || j.status === "queued"
      );
      if (!hasActive && q.state.data?.data.length) {
        refreshCredits(queryClient);
      }
      return hasActive ? 2000 : false;
    },
  });

  // The workspace's own prospects, to pick from instead of typing their details in again.
  const prospects = useQuery({
    queryKey: ["prospects", "activations"],
    queryFn: enrichmentApi.listActivations,
    enabled: authReady,
    staleTime: 60_000,
  });
  const matchingProspects = useMemo(() => {
    const q = prospectQuery.trim().toLowerCase();
    const all = (prospects.data?.data ?? []).filter((p) => prospectFacts(p).domain);
    if (!q) return all;
    return all.filter((p) => {
      const f = prospectFacts(p);
      return [f.name, f.title, f.company, f.domain, f.email].some((v) => v?.toLowerCase().includes(q));
    });
  }, [prospects.data, prospectQuery]);
  const prospectPages = Math.max(1, Math.ceil(matchingProspects.length / PROSPECTS_PAGE_SIZE));
  const prospectPage = Math.min(prospectsPage, prospectPages);
  const shownProspects = matchingProspects.slice((prospectPage - 1) * PROSPECTS_PAGE_SIZE, prospectPage * PROSPECTS_PAGE_SIZE);
  const pickedFacts = picked ? prospectFacts(picked) : null;

  const jobList = jobs.data?.data ?? [];
  const selectedJob = jobList.find((j) => j.id === selectedJobId);
  // Best-effort match against the Enrichment Efficiency chart's per-day buckets — both sides
  // bucket by local calendar day, but the frontend and backend aren't guaranteed to share a
  // timezone, so this is a close approximation rather than a guaranteed-exact match.
  const filteredJobList = jobsDateFilter
    ? jobList.filter((j) => new Date(j.queuedAt).toLocaleDateString("en-CA") === jobsDateFilter)
    : jobList;
  const jobsTotalPages = Math.max(1, Math.ceil(filteredJobList.length / JOBS_PAGE_SIZE));
  const jobsPageClamped = Math.min(jobsPage, jobsTotalPages);
  const pagedJobs = filteredJobList.slice(
    (jobsPageClamped - 1) * JOBS_PAGE_SIZE,
    jobsPageClamped * JOBS_PAGE_SIZE
  );

  const jumpToDay = (isoDate: string) => {
    setJobsDateFilter(isoDate);
    setJobsPage(1);
    document.getElementById("recent-jobs-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const enrich = useMutation({
    mutationFn: () =>
      enrichmentApi.enrichProspect(
        picked!.prospectId,
        {
          prospectId: picked!.prospectId,
          companyId: picked!.companyId || undefined,
          companyDomain: pickedFacts!.domain!,
          fullName: pickedFacts!.name,
          title: pickedFacts!.title,
          email: pickedFacts!.email,
          linkedinUrl: pickedFacts!.linkedinUrl,
        },
        fields
      ),
    onMutate: () => {
      const optimisticId = createOptimisticJobId();
      prependOptimisticJob(queryClient, {
        id: optimisticId,
        prospectId: picked?.prospectId ?? "…",
        fieldsRequested: fields,
      });
      return { optimisticId };
    },
    onSuccess: (data, _vars, context) => {
      setFormError(null);
      upsertJobFromEnrichResponse(
        queryClient,
        data,
        picked?.prospectId ?? "",
        fields,
        context?.optimisticId
      );
      syncCreditsAfterEnrich(queryClient, data.creditsUsed);
      if (data.jobId) openJob(data.jobId);
    },
    onError: (err, _vars, context) => {
      if (context?.optimisticId) {
        removeJobFromCache(queryClient, context.optimisticId);
      }
      if (handleCreditsError(err, showInsufficientCredits)) return;
      if (err instanceof ApiError) {
        setFormError("Something went wrong. Please try again.");
      } else {
        setFormError("We couldn't complete this request. Please try again.");
      }
    },
  });

  const retryJob = useMutation({
    mutationFn: (job: EnrichmentJob) => enrichmentApi.retryJob(job.id),
    onSuccess: (data, job) => {
      upsertJobFromEnrichResponse(
        queryClient,
        data,
        job.prospectId,
        job.fieldsRequested as EnrichField[]
      );
      syncCreditsAfterEnrich(queryClient, data.creditsUsed);
    },
    onError: (err) => {
      handleCreditsError(err, showInsufficientCredits);
    },
  });

  const toggleField = (id: EnrichField) =>
    setFields((cur) => (cur.includes(id) ? cur.filter((f) => f !== id) : [...cur, id]));

  const canSubmit = Boolean(pickedFacts?.domain) && fields.length > 0 && !enrich.isPending;

  const handleEnrich = () => {
    if (redirectToIcpSetup("/enrichment")) return;
    if (!requireCredits(1)) return;
    enrich.mutate();
  };

  if (authReady && icpLoading) {
    return (
      <PageShell>
        <PageHeader title="Enrichment" description="Loading…" />
        <p className="text-sm text-muted-foreground">Checking ICP configuration…</p>
      </PageShell>
    );
  }


  return (
    <PageShell>
      <PageHeader
        title="Enrichment"
        description="Find and verify emails, firmographics, and score-gated phone numbers on demand."
        actions={<GuideLink slug="enrichment" label="Enrichment guide" compact />}
      />

      <DemoBanner />

      <div className="mb-8">
        <EnrichmentSuccessChart data={efficiency.data?.data} isLoading={efficiency.isLoading} onDayClick={jumpToDay} />
      </div>

      <div className="grid gap-8 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader className="pb-4">
            <CardTitle className="text-base sm:text-lg">Enrich a prospect</CardTitle>
            <CardDescription>
              Pick someone already in your workspace, choose what to find, and run it. A LinkedIn URL on their
              profile improves phone match rates.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    aria-label="Search your prospects"
                    placeholder="Search by name, title, company or email…"
                    value={prospectQuery}
                    onChange={(e) => {
                      setProspectQuery(e.target.value);
                      setProspectsPage(1);
                    }}
                    className="pl-9"
                  />
                </div>
                <Link href="/prospects/add" className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-medium hover:bg-accent">
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Add a prospect
                </Link>
              </div>

              {prospects.isLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-12 w-full rounded-lg" />
                  ))}
                </div>
              ) : prospects.isError ? (
                <Alert variant="error">We couldn&apos;t load your prospects. Please refresh the page.</Alert>
              ) : shownProspects.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  {prospectQuery.trim()
                    ? "No prospect matches that search."
                    : "No prospects yet. Add people from Search, a list, or Add a prospect."}
                </p>
              ) : (
                <ul role="listbox" aria-label="Prospects" className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                  {shownProspects.map((p) => {
                    const f = prospectFacts(p);
                    const on = picked?.prospectId === p.prospectId;
                    return (
                      <li key={p.prospectId} role="option" aria-selected={on}>
                        <button
                          type="button"
                          onClick={() => setPicked(on ? null : p)}
                          className={cn(
                            "flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors",
                            on ? "bg-primary/10" : "hover:bg-accent/60"
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                              on ? "border-primary bg-primary" : "border-border-strong"
                            )}
                          >
                            {on && <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{f.name ?? f.email ?? "Unnamed prospect"}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {[f.title, f.company].filter(Boolean).join(" · ") || f.domain}
                            </span>
                          </span>
                          <span className="hidden shrink-0 gap-1 sm:flex">
                            <Badge tone={f.email ? "success" : "muted"}>{f.email ? "Email" : "No email"}</Badge>
                            {f.linkedinUrl && <Badge tone="muted">LinkedIn</Badge>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {prospectPages > 1 && (
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    {matchingProspects.length} prospects · page {prospectPage} of {prospectPages}
                  </span>
                  <span className="flex gap-1">
                    <Button variant="ghost" size="sm" className="h-7 px-2" aria-label="Previous prospects" disabled={prospectPage <= 1} onClick={() => setProspectsPage(prospectPage - 1)}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 px-2" aria-label="Next prospects" disabled={prospectPage >= prospectPages} onClick={() => setProspectsPage(prospectPage + 1)}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </span>
                </div>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Fields to enrich</p>
              <div className="flex flex-wrap gap-2">
                {ALL_FIELDS.map((f) => {
                  const on = fields.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleField(f.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors",
                        on
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border text-muted-foreground hover:bg-accent"
                      )}
                    >
                      {f.label}
                      {f.hint && <span className="text-xs opacity-70">({f.hint})</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center">
              <Button
                onClick={handleEnrich}
                disabled={!canSubmit}
                variant={enrich.isSuccess && !enrich.isPending ? "outline" : "default"}
                className="w-full sm:w-auto"
              >
                {enrich.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : enrich.isSuccess ? (
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                ) : (
                  <Zap className="h-4 w-4" />
                )}
                {enrich.isPending
                  ? "Running…"
                  : enrich.isSuccess
                    ? "Run again"
                    : "Run enrichment"}
              </Button>
              {formError && <Alert variant="error">{formError}</Alert>}
            </div>

            {enrich.data && (
              <div className="space-y-4 rounded-lg border border-border bg-muted/30 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusTone(enrich.data.status)}>{enrich.data.status}</Badge>
                  <span className="text-sm text-muted-foreground">
                    {enrich.data.creditsUsed} credit(s) used
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto h-8 text-xs"
                    onClick={() => openJob(enrich.data!.jobId)}
                  >
                    View job
                  </Button>
                </div>
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <ResultRow
                    icon={<Mail className="h-4 w-4" />}
                    label="Email"
                    value={resultValue(enrich.data.results, "email")}
                    status={resultValue(enrich.data.results, "email_status")}
                    verificationSource={
                      enrich.data.results.find((r) => r.field === "email_status" || r.field === "validation") ??
                      undefined
                    }
                  />
                  <ResultRow
                    icon={<Phone className="h-4 w-4" />}
                    label="Phone"
                    value={resultValue(enrich.data.results, "phone")}
                  />
                </dl>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2" id="recent-jobs-card">
          <CardHeader className="pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base sm:text-lg">Recent jobs</CardTitle>
                <CardDescription>Click a job for full details.</CardDescription>
              </div>
              {jobsDateFilter && (
                <button
                  type="button"
                  onClick={() => { setJobsDateFilter(null); setJobsPage(1); }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-950"
                >
                  {new Date(jobsDateFilter).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  <span aria-hidden>×</span>
                  <span className="sr-only">Clear date filter</span>
                </button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {authReady && jobs.error && (
              <Alert variant="error" title="Something went wrong" dismissible onRetry={() => jobs.refetch()}>
                We couldn&apos;t load your recent jobs. Please try again.
              </Alert>
            )}
            {(!authReady || jobs.isLoading) && !jobList.length ? (
              <ul className="divide-y">
                {Array.from({ length: 4 }).map((_, i) => (
                  <li key={i} className="py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2">
                          <Skeleton className="h-4 w-32" />
                          <Skeleton className="h-5 w-16 rounded-full" />
                        </div>
                        <Skeleton className="h-3 w-24" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : !jobList.length ? (
              authReady &&
              !jobs.error && (
                <p className="py-8 text-center text-sm text-muted-foreground">No jobs yet.</p>
              )
            ) : filteredJobList.length ? (
              <>
                <ul className="divide-y">
                  {pagedJobs.map((job) => (
                    <JobListItem
                      key={job.id}
                      job={job}
                      selected={selectedJobId === job.id}
                      onSelect={() => openJob(job.id)}
                      onRetry={
                        job.status === "failed"
                          ? () => {
                              if (redirectToIcpSetup("/enrichment")) return;
                              if (!requireCredits(1)) return;
                              retryJob.mutate(job);
                            }
                          : undefined
                      }
                      retrying={retryJob.isPending && retryJob.variables?.id === job.id}
                    />
                  ))}
                </ul>
                {filteredJobList.length > JOBS_PAGE_SIZE && (
                  <div className="mt-4 flex items-center justify-between gap-2 border-t pt-4">
                    <p className="text-xs text-muted-foreground">
                      Page {jobsPageClamped} of {jobsTotalPages}
                    </p>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setJobsPage((p) => Math.max(1, p - 1))}
                        disabled={jobsPageClamped === 1}
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Prev
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setJobsPage((p) => Math.min(jobsTotalPages, p + 1))}
                        disabled={jobsPageClamped >= jobsTotalPages}
                        aria-label="Next page"
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No jobs on that day.{" "}
                <button
                  type="button"
                  className="underline underline-offset-2 hover:text-foreground"
                  onClick={() => { setJobsDateFilter(null); setJobsPage(1); }}
                >
                  Clear filter
                </button>
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <JobDetailSheet
        jobId={selectedJobId}
        fallbackJob={selectedJob}
        open={!!selectedJobId}
        onClose={closeJob}
      />
    </PageShell>
  );
}

function JobListItem({
  job,
  selected,
  onSelect,
  onRetry,
  retrying,
}: {
  job: EnrichmentJob;
  selected: boolean;
  onSelect: () => void;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const email = resultValue(job.results, "email");

  return (
    <li>
      <div
        className={cn(
          "flex w-full items-center gap-2 py-3 text-sm transition-colors",
          selected && "bg-accent/60"
        )}
      >
        <button
          type="button"
          onClick={onSelect}
          className="flex min-w-0 flex-1 items-center gap-3 text-left hover:bg-accent/50"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{shortId(job.prospectId, 16)}</span>
              <Badge tone={statusTone(job.status)}>{job.status}</Badge>
              {(job.status === "running" || job.status === "queued") && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden />
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {job.fieldsRequested.join(", ")}
              {email ? ` · ${email}` : ""}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground/80">
              {formatJobTime(job.completedAt ?? job.startedAt ?? job.queuedAt)} · {job.creditsUsed} cr
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
        {onRetry && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            disabled={retrying}
            onClick={(e) => {
              e.stopPropagation();
              onRetry();
            }}
          >
            {retrying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Retry
          </Button>
        )}
      </div>
    </li>
  );
}

function ResultRow({
  icon,
  label,
  value,
  status,
  verificationSource,
}: {
  icon: React.ReactNode;
  label: string;
  value?: string;
  status?: string;
  verificationSource?: FieldResult;
}) {
  const sourceLine = verificationSource ? verificationSourceLine(verificationSource) : null;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">{icon}</span>
        <span className="font-medium">{label}</span>
        <span className="break-all">{value ?? "—"}</span>
        {status && <Badge tone={statusTone(status)}>{status}</Badge>}
      </div>
      {sourceLine && <p className="pl-6 text-xs font-medium text-foreground/80">{sourceLine}</p>}
    </div>
  );
}
