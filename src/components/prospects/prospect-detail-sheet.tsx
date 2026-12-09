"use client";

import { Check, X as XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, Loader2, Sparkles, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { EmailVerifyBadge } from "@/components/prospects/email-verify-badge";
import { ScoreBadge } from "@/components/scoring/score-badge";
import { SignalBadges } from "@/components/signals/signal-badges";
import { FieldEvidenceBadge } from "@/components/prospects/field-evidence-badge";
import { GenerateDraftFromProspect } from "@/components/prospects/generate-draft-from-prospect";
import { EnrollFromProspect } from "@/components/sequences/enroll-from-prospect";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { ApiError, formatQueryError, useApiFetch, useAuthReady } from "@/lib/api-client";
import { syncCreditsAfterEnrich, useEnrichmentApi } from "@/lib/enrichment";
import { scoreBandColor, scoreBandLabel } from "@/lib/scoring";
import type { DimensionScore, ListMemberDetail, ProspectDetail, ProspectSnapshotInput, ProspectSummary, ScoreResult } from "@/types/api";

function DetailRow({
  label,
  value,
  entityId,
  entityType,
  attribute,
}: {
  label: string;
  value: string | number | boolean | null | undefined;
  entityId?: string | null;
  entityType?: "prospect" | "company";
  attribute?: string;
}) {
  if (value == null || value === "" || value === false) return null;
  const display = typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
  return (
    <div className="grid gap-0.5 border-b border-border py-3 last:border-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground flex items-center flex-wrap gap-1">
        <span>{label}</span>
        {entityId && entityType && attribute && (
          <FieldEvidenceBadge entityId={entityId} entityType={entityType} attribute={attribute} />
        )}
      </dt>
      <dd className="text-sm break-words">{display}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h3 className="text-sm font-semibold">{title}</h3>
      <dl>{children}</dl>
    </section>
  );
}

function formatMoney(n?: number) {
  if (n == null) return undefined;
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${n}`;
}

const DIMENSION_LABELS: Record<string, string> = {
  industry: "Industry",
  seniority: "Seniority",
  geography: "Geography",
  company_size: "Company size",
  title: "Title",
  signals: "Intent signals",
};

const DIMENSION_ORDER = ["industry", "seniority", "geography", "company_size", "title", "signals"];

interface EvidenceRow {
  id: string;
  workspaceId: string;
  entityType: string;
  entityId: string;
  attribute: string;
  value: Record<string, unknown>;
  source: string;
  observedAt: string;
  retrievedAt: string;
  confidence: number;
  freshnessExpiresAt: string;
  method: string;
  resolutionRuleOrModelVersion: string | null;
}

const NOT_IN_ICP = "Not in your ICP";

function DimensionRow({ name, dim }: { name: string; dim: DimensionScore }) {
  const label = DIMENSION_LABELS[name] ?? name.replace(/_/g, " ");
  // A fit factor that did not count (not in the ICP, or the prospect value is unknown) is shown muted
  // with its explanation, not as a 0% miss. Old rows lack `counted`: fall back to the explanation text.
  // Intent signals always keep their bar.
  const notCounted = dim.explanation === NOT_IN_ICP || (dim.counted === false && name !== "signals");
  if (notCounted) {
    return (
      <div data-dimension data-muted="true" className="grid gap-1 py-2 border-b border-border/50 last:border-0 opacity-60">
        <div className="flex items-center gap-2">
          <span className="min-w-[90px] text-xs font-medium text-muted-foreground">{label}</span>
          <span className="text-[11px] text-muted-foreground">{dim.explanation || "Not counted"}</span>
        </div>
      </div>
    );
  }
  const pct = Math.max(0, Math.min(100, dim.score));
  const barColor = dim.matched
    ? "bg-emerald-500 dark:bg-emerald-400"
    : "bg-rose-400 dark:bg-rose-500";

  return (
    <div data-dimension className="grid gap-1 py-2 border-b border-border/50 last:border-0">
      <div className="flex items-center gap-2">
        <span
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
            dim.matched
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400"
              : "bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-400"
          }`}
          aria-hidden
        >
          {dim.matched ? <Check className="h-3 w-3" /> : <XIcon className="h-3 w-3" />}
        </span>
        <span className="min-w-[90px] text-xs font-medium text-foreground">{label}</span>
        <div className="flex flex-1 items-center gap-2">
          <div data-bar className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="w-7 text-right text-[11px] font-semibold tabular-nums text-muted-foreground">
            {pct}
          </span>
        </div>
      </div>
      {dim.explanation && (
        <p className="pl-6 text-[11px] leading-snug text-muted-foreground">{dim.explanation}</p>
      )}
    </div>
  );
}

function IcpScoreCard({
  score,
  band,
  reasoning,
  intentScore,
  outreachReadiness,
  source,
  lowConfidence,
  stale,
  dimensions,
  isPending,
  onRescore,
  entityId,
  entityType,
}: {
  score: number;
  band: string | null;
  reasoning: string | null;
  intentScore?: number | null;
  outreachReadiness?: string | null;
  source?: "rules" | "rules+llm" | null;
  lowConfidence?: boolean | null;
  stale?: boolean;
  dimensions?: Record<string, DimensionScore> | null;
  isPending: boolean;
  onRescore: () => void;
  entityId?: string | null;
  entityType?: "prospect" | "company";
}) {
  const colors = scoreBandColor(score);
  // N of M: M = fit factors the ICP constrains, N = those actually evaluated. Old rows lack
  // `counted`, so the line is hidden rather than guessed.
  const fitFactors = dimensions
    ? Object.entries(dimensions).filter(([k, d]) => k !== "signals" && d.explanation !== NOT_IN_ICP)
    : [];
  const hasCounted = fitFactors.length > 0 && fitFactors.every(([, d]) => d.counted !== undefined);
  const countedFactors = fitFactors.filter(([, d]) => d.counted).length;
  const orderedDims = dimensions
    ? [
        ...DIMENSION_ORDER.filter((k) => k in dimensions).map((k) => [k, dimensions[k]] as [string, DimensionScore]),
        ...Object.entries(dimensions).filter(([k]) => !DIMENSION_ORDER.includes(k)),
      ]
    : [];

  // Add expandable state for evidence panel
  const [showEvidence, setShowEvidence] = useState(false);
  const api = useApiFetch();
  const authReady = useAuthReady();

  // Fetch evidence from the ledger
  const { data: evidenceData, isLoading: evidenceLoading, error: evidenceError } = useQuery<{ data: EvidenceRow[] }>({
    queryKey: ["evidence", entityType, entityId, "icpScore"],
    queryFn: async () => {
      if (!entityType || !entityId) throw new Error("Missing entity information");
      return api<{ data: EvidenceRow[] }>(
        `/api/v1/evidence?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}&attribute=icpScore`
      );
    },
    enabled: authReady && Boolean(entityId) && showEvidence,
    staleTime: 30_000,
    retry: 1,
  });

  const evidence = evidenceData?.data || [];
  const hasWarnings = evidence.some(item => {
    const { hasWarnings } = getEvidenceStatus(item);
    return hasWarnings;
  });

  // Helper to check evidence status with date validation
  const getEvidenceStatus = (item: EvidenceRow) => {
    const now = new Date();
    let isExpiringSoon = false;
    try {
      const expiresAt = new Date(item.freshnessExpiresAt);
      if (!isNaN(expiresAt.getTime())) {
        const timeUntilExpiry = expiresAt.getTime() - now.getTime();
        isExpiringSoon = timeUntilExpiry < 24 * 60 * 60 * 1000; // Within 24 hours
      }
    } catch {
      // If date parsing fails, don't mark as expiring soon
      isExpiringSoon = false;
    }
    const isLowConfidence = item.confidence < 0.7;
    return { isExpiringSoon, isLowConfidence, hasWarnings: isExpiringSoon || isLowConfidence };
  };

  // Format dates for display with fallback
  const formatDate = (dateStr: string | undefined | null) => {
    if (!dateStr) return "Unknown date";
    try {
      return new Date(dateStr).toLocaleString();
    } catch {
      return "Invalid date";
    }
  };

  // Get status badge styling
  const getStatusClasses = (item: EvidenceRow) => {
    const { isExpiringSoon, isLowConfidence } = getEvidenceStatus(item);
    if (isExpiringSoon || isLowConfidence) {
      return {
        badge: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
        border: "border-amber-200 dark:border-amber-800",
      };
    }
    return {
      badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
      border: "border-emerald-200 dark:border-emerald-800",
    };
  };

  return (
    <div className={`rounded-xl border p-4 ${colors.bg} ${colors.border}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <ScoreBadge score={score} reasoning={reasoning} />
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground" title="ICP/Firmographic match - how well this prospect matches your ideal customer profile">Fit Score</p>
            {lowConfidence ? (
              <p className="text-sm font-bold text-muted-foreground">Low confidence</p>
            ) : (
              band && <p className={`text-sm font-bold ${colors.text}`}>{band} fit</p>
            )}
            {hasCounted && (
              <p className="text-[11px] text-muted-foreground">
                Based on {countedFactors} of {fitFactors.length} factors
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {source && (
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
              source === "rules+llm"
                ? "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300"
                : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
            }`}>
              {source === "rules+llm" ? "AI-assisted" : "Rules"}
            </span>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={onRescore}
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Sparkles className={`h-3 w-3 ${colors.text}`} />
            )}
            Re-score
          </Button>
        </div>
      </div>

      {stale && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-md bg-amber-100 px-3 py-2 text-xs text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
          <span>ICP changed since this was scored</span>
          <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={onRescore} disabled={isPending}>
            Re-score now
          </Button>
        </div>
      )}

      {(intentScore != null || outreachReadiness) && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-current/10 pt-3">
          {intentScore != null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              Timing <span className="font-bold" title="Signal-stacking score - how recent and relevant the buying signals are for this prospect">{intentScore}</span>
            </span>
          )}
          {outreachReadiness && (
            <span className="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-medium text-violet-700 dark:bg-violet-900/40 dark:text-violet-300">
              {outreachReadiness}
            </span>
          )}
        </div>
      )}

      {orderedDims.length > 0 && (
        <div className="mt-3 border-t border-current/10 pt-3">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Score breakdown
          </p>
          <dl>
            {orderedDims.map(([key, dim]) => (
              <DimensionRow key={key} name={key} dim={dim} />
            ))}
          </dl>
        </div>
      )}

      {/* Evidence panel - Why this account */}
      {entityId && (
        <div className="mt-3 border-t border-current/10 pt-3">
          <button
            onClick={() => setShowEvidence(!showEvidence)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Why this score? (evidence ledger)
              </p>
              {hasWarnings && !showEvidence && (
                <span className="inline-flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" title="Evidence has warnings" />
              )}
            </div>
            <ChevronDown
              className={`h-4 w-4 text-muted-foreground transition-transform ${showEvidence ? "rotate-180" : ""}`}
            />
          </button>

          {showEvidence && (
            <div className="mt-2 space-y-3">
              {evidenceLoading ? (
                <div className="space-y-3">
                  <div className="rounded-lg border border-border p-3 animate-pulse">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <div className="h-5 w-20 rounded-full bg-muted" />
                      <div className="h-4 w-24 rounded bg-muted" />
                    </div>
                    <div className="space-y-1">
                      <div className="h-3 w-48 rounded bg-muted" />
                      <div className="h-3 w-40 rounded bg-muted" />
                    </div>
                  </div>
                  <div className="rounded-lg border border-border p-3 animate-pulse">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <div className="h-5 w-20 rounded-full bg-muted" />
                      <div className="h-4 w-24 rounded bg-muted" />
                    </div>
                    <div className="space-y-1">
                      <div className="h-3 w-48 rounded bg-muted" />
                      <div className="h-3 w-40 rounded bg-muted" />
                    </div>
                  </div>
                </div>
              ) : evidenceError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-900/20">
                  <p className="text-sm text-red-600 dark:text-red-400">
                    Failed to load evidence. Please try again.
                  </p>
                  <button
                    onClick={() => setShowEvidence(false)}
                    className="mt-2 text-xs underline text-red-500 hover:text-red-700"
                  >
                    Close and retry
                  </button>
                </div>
              ) : evidence.length === 0 ? (
                <p className="py-2 text-sm text-muted-foreground">No evidence records found for this score.</p>
              ) : (
                evidence.map((item) => {
                  const statusClasses = getStatusClasses(item);
                  const { isExpiringSoon, isLowConfidence } = getEvidenceStatus(item);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-lg border p-3 ${statusClasses.border} transition-all hover:shadow-sm`}
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <Badge className={statusClasses.badge}>
                          {item.source.replace(/_/g, " ")}
                        </Badge>
                        <span className="text-xs font-medium">
                          Confidence: {Math.round(item.confidence * 100)}%
                        </span>
                        {isLowConfidence && (
                          <span className="text-xs font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1">
                            Low confidence
                          </span>
                        )}
                        {isExpiringSoon && (
                          <span className="text-xs font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1">
                            Expiring soon
                          </span>
                        )}
                      </div>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <p>Observed: {formatDate(item.observedAt)}</p>
                        <p>Expires: {formatDate(item.freshnessExpiresAt)}</p>
                        {item.resolutionRuleOrModelVersion && (
                          <p>Model version: {item.resolutionRuleOrModelVersion}</p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ProspectDetailSheet({
  prospect,
  member,
  score,
  enrichedEmail,
  enrichedEmailStatus,
  open,
  onClose,
}: {
  prospect: ProspectSummary | null;
  member?: ListMemberDetail | null;
  score?: { score: number; reasoning?: string | null } | null;
  enrichedEmail?: string;
  enrichedEmailStatus?: string;
  open: boolean;
  onClose: () => void;
}) {
  const api = useApiFetch();
  const authReady = useAuthReady();
  const enrichmentApi = useEnrichmentApi();
  const queryClient = useQueryClient();
  const prospectId = prospect?.prospectId ?? member?.prospectId ?? null;

  const detail = useQuery({
    queryKey: ["prospects", "detail", prospectId],
    queryFn: () => api<ProspectDetail>(`/api/v1/search/prospects/${prospectId}`),
    enabled: authReady && open && Boolean(prospectId),
    staleTime: 60_000,
  });

  // Cached score from a previous Score button click inside this sheet — read-only, populated
  // via queryClient.setQueryData in scoreMutation's onSuccess below, never fetched itself.
  const cachedScore = useQuery<ScoreResult>({
    queryKey: ["prospect-score", prospectId],
    queryFn: () => Promise.resolve(undefined as unknown as ScoreResult),
    enabled: false,
    staleTime: Infinity,
  });

  const scoreResult = cachedScore.data;

  const scoreMutation = useMutation({
    mutationFn: () => {
      const p = detail.data ?? prospect;
      if (!p) throw new Error("No prospect data");
      const snapshot: ProspectSnapshotInput = {
        prospectId: p.prospectId,
        companyId: p.companyId,
        fullName: p.fullName,
        title: p.title,
        seniority: p.seniority,
        industry: p.industry,
        country: p.country,
        companyDomain: p.companyDomain,
        employeeCount: p.employeeCount,
      };
      return enrichmentApi.scoreProspect(snapshot);
    },
    onSuccess: (data) => {
      queryClient.setQueryData<ScoreResult>(["prospect-score", prospectId], data);
      syncCreditsAfterEnrich(queryClient, data.creditsUsed ?? 0);
      void queryClient.invalidateQueries({ queryKey: ["scores"] });
      void queryClient.invalidateQueries({ queryKey: ["prospects", "detail", prospectId] });
    },
  });

  const d = detail.data ?? prospect;
  if (!d) return null;

  const title = d.fullName || d.companyName || "Prospect";
  const subtitle =
    d.recordType === "company"
      ? d.companyDomain
      : [d.title, d.companyDomain].filter(Boolean).join(" · ");

  // member.verification is the real Email Intelligence result the list page already fetched
  // (GET /lists/:id) — the same data used to gate sends, not just a loose snapshot field.
  // "no_email" is itself a real status (verification ran and found nothing to send to), which
  // is more informative than the field silently being blank.
  const verification = member?.verification;
  const email =
    enrichedEmail ?? verification?.email ?? detail.data?.email ?? (member?.snapshot as { email?: string })?.email;
  const emailStatus =
    enrichedEmailStatus ?? (member?.snapshot as { emailStatus?: string })?.emailStatus;

  // SS-11: Resolve fit/timing scores with backward compatibility for old icpScore/intentScore
  const resolvedFitScore = scoreResult?.icpScore ?? score?.score ?? d.fitScore ?? d.icpScore;
  const resolvedTimingScore = scoreResult?.intentScore ?? d.timingScore ?? d.intentScore;
  const resolvedReasoning = scoreResult?.reasoning ?? score?.reasoning ?? null;
  const resolvedBand = resolvedFitScore != null ? scoreBandLabel(resolvedFitScore) : null;
  const resolvedSource = scoreResult?.source ?? detail.data?.source;
  const resolvedDimensions = scoreResult?.dimensions ?? detail.data?.dimensions;
  const resolvedLowConfidence = scoreResult?.lowConfidence ?? detail.data?.lowConfidence;
  const resolvedIcpVersion = scoreResult?.icpVersion ?? detail.data?.icpVersion;
  const currentIcpVersion = detail.data?.currentIcpVersion;
  const isStale = resolvedIcpVersion != null && currentIcpVersion != null && resolvedIcpVersion < currentIcpVersion;
  // Pain points: prefer real-time mutation result, then fall back to stored detail
  const resolvedPainPoints = scoreResult?.painPoints ?? d.painPoints;
  const resolvedPainRationale = scoreResult?.painPointsRationale ?? d.painPointsRationale;

  const isIcpError =
    scoreMutation.error instanceof ApiError && scoreMutation.error.status === 400;

  const overlaySignals = (member?.signals?.length ? member.signals : d.signals) ?? [];
  const overlayEntityId = d.companyId || d.prospectId;
  const overlayEntityType = d.recordType === "company" || (d.companyId && d.companyId !== d.prospectId)
    ? "company"
    : "prospect";

  return (
    <Sheet open={open} onClose={onClose} title={title} description={subtitle || "Prospect details"}>
      <div className="space-y-6">
        {detail.isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading full record…
          </div>
        )}

        {detail.error && (
          <Alert variant="warning">
            {formatQueryError(detail.error, "Could not load full details — showing summary only.")}
          </Alert>
        )}

        {overlaySignals.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Active signals
            </p>
            <SignalBadges
              entityId={overlayEntityId}
              entityType={overlayEntityType}
              signals={overlaySignals}
            />
          </div>
        )}

        {/* ICP Score card */}
        {resolvedFitScore != null ? (
          <IcpScoreCard
            score={resolvedFitScore}
            band={resolvedBand}
            reasoning={resolvedReasoning}
            intentScore={resolvedTimingScore}
            outreachReadiness={d.outreachReadiness}
            source={resolvedSource}
            lowConfidence={resolvedLowConfidence}
            stale={isStale}
            dimensions={resolvedDimensions}
            isPending={scoreMutation.isPending}
            onRescore={() => scoreMutation.mutate()}
            entityId={overlayEntityId}
            entityType={overlayEntityType}
          />
        ) : (
          <div className="flex items-center justify-between rounded-lg border border-dashed border-border bg-muted/30 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Fit Score</p>
                <p className="text-xs text-muted-foreground">Not scored yet</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs"
              onClick={() => scoreMutation.mutate()}
              disabled={scoreMutation.isPending}
            >
              {scoreMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              )}
              {scoreMutation.isPending ? "Scoring…" : "Score with AI"}
            </Button>
          </div>
        )}

        {isIcpError && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950/40">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-white dark:bg-amber-500">
              <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden>
                <path d="M5 1a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 5 1Zm0 7a.875.875 0 1 1 0-1.75A.875.875 0 0 1 5 8Z" />
              </svg>
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">ICP not configured</p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
                Set up your Ideal Customer Profile to enable AI scoring.
              </p>
              <Link
                href="/settings/icp"
                className="mt-2 inline-flex items-center gap-1 rounded-md bg-amber-400 px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:bg-amber-500 dark:bg-amber-500 dark:hover:bg-amber-400"
              >
                Set up ICP →
              </Link>
            </div>
          </div>
        )}
        {scoreMutation.error && !isIcpError && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-400">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden className="shrink-0">
              <path d="M7 1a6 6 0 1 1 0 12A6 6 0 0 1 7 1Zm0 3.25a.75.75 0 0 0-.75.75v2.5a.75.75 0 0 0 1.5 0V5A.75.75 0 0 0 7 4.25Zm0 5.5a.875.875 0 1 0 0-1.75.875.875 0 0 0 0 1.75Z" />
            </svg>
            Could not score this prospect. Please try again.
          </div>
        )}

        {detail.data?.linkedinUrl && (
          <a
            href={detail.data.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            View LinkedIn profile
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}

        {prospectId && (
          <div className="space-y-3">
            <GenerateDraftFromProspect
              prospectId={prospectId}
              fullName={d.fullName}
              title={d.title}
              companyName={d.companyName}
              companyDomain={d.companyDomain}
            />
            <EnrollFromProspect prospectId={prospectId} />
          </div>
        )}

        <Section title="Contact">
          <DetailRow label="Full name" value={d.fullName} />
          <DetailRow label="Title" value={d.title} entityId={prospectId} entityType="prospect" attribute="title" />
          <DetailRow label="Department" value={detail.data?.department} />
          <DetailRow label="Seniority" value={d.seniority !== "unknown" ? d.seniority : undefined} />
          <DetailRow label="Job function" value={detail.data?.jobFunction} />
          <DetailRow label="Email" value={email ?? (verification ? "Not found" : undefined)} entityId={prospectId} entityType="prospect" attribute="email" />
          {verification ? (
            <div className="grid gap-0.5 border-b border-border py-3 last:border-0">
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Email status
              </dt>
              <dd className="text-sm">
                <EmailVerifyBadge
                  status={verification.status}
                  deliverabilityScore={verification.deliverabilityScore}
                  provider={verification.provider}
                />
              </dd>
            </div>
          ) : (
            emailStatus && <DetailRow label="Email status" value={emailStatus} />
          )}
          <DetailRow label="Phone" value={detail.data?.phone} entityId={prospectId} entityType="prospect" attribute="phone" />
          <DetailRow label="LinkedIn" value={detail.data?.linkedinUrl} />
          <DetailRow label="Country" value={d.country} />
          <DetailRow
            label="State"
            value={detail.data?.state ?? ("state" in (prospect ?? {}) ? (prospect as { state?: string }).state : undefined)}
          />
          <DetailRow
            label="City"
            value={detail.data?.city ?? ("city" in (prospect ?? {}) ? (prospect as { city?: string }).city : undefined)}
          />
        </Section>

        <Section title="Company">
          <DetailRow label="Company name" value={d.companyName} entityId={d.companyId || prospectId} entityType="company" attribute="name" />
          <DetailRow label="Domain" value={d.companyDomain} />
          <DetailRow label="Industry" value={d.industry} entityId={d.companyId || prospectId} entityType="company" attribute="industry" />
          <DetailRow label="Sub-industry" value={detail.data?.subIndustry} />
          <DetailRow label="Record type" value={d.recordType} />
          <DetailRow label="Employees" value={d.employeeCount?.toLocaleString()} entityId={d.companyId || prospectId} entityType="company" attribute="employeeCount" />
          <DetailRow label="Size bucket" value={detail.data?.employeeBucket} />
          <DetailRow label="Stage" value={detail.data?.companyStage} />
          <DetailRow label="Founded year" value={detail.data?.foundedYear} />
          <DetailRow
            label="Headcount growth"
            value={
              detail.data?.headcountGrowth != null
                ? `${detail.data.headcountGrowth}%`
                : undefined
            }
          />
          <DetailRow label="Email provider" value={detail.data?.companyEmailProvider} />
          <DetailRow label="Currently hiring" value={detail.data?.currentlyHiring} />
        </Section>

        <Section title="Funding & revenue">
          <DetailRow label="Annual revenue" value={formatMoney(detail.data?.annualRevenue)} />
          <DetailRow label="Total funding" value={formatMoney(detail.data?.totalFunding)} />
          <DetailRow label="Last round" value={detail.data?.lastFundingRound} />
          <DetailRow label="Last round date" value={detail.data?.lastFundingDate} />
        </Section>

        <Section title="Experience">
          <DetailRow label="Years at company" value={detail.data?.yearsAtCompany} />
          <DetailRow label="Years in role" value={detail.data?.yearsInRole} />
          <DetailRow label="Total experience" value={detail.data?.totalYearsExperience} />
          <DetailRow label="Previous company" value={detail.data?.previousCompany} />
        </Section>

        {resolvedPainPoints && resolvedPainPoints.length > 0 && (
          <Section title="Pain points">
            <div className="flex flex-wrap gap-1.5 py-2">
              {resolvedPainPoints.map((p) => (
                <Badge key={p} tone="warning">
                  {p.replace(/_/g, " ")}
                </Badge>
              ))}
            </div>
            {resolvedPainRationale && (
              <p className="mt-1 text-xs leading-snug text-muted-foreground">
                {resolvedPainRationale}
              </p>
            )}
          </Section>
        )}

        {d.signals && d.signals.length > 0 && (
          <Section title="Signals">
            <ul className="space-y-2 py-2">
              {d.signals.map((s) => (
                <li key={`${s.type}-${s.observedAt}`} className="text-sm">
                  <span className="font-medium">{s.type.replace(/_/g, " ")}</span>
                  {s.detail && <span className="text-muted-foreground"> — {s.detail}</span>}
                  <span className="block text-xs text-muted-foreground">
                    {new Date(s.observedAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {d.techStack && d.techStack.length > 0 && (
          <Section title="Technographics">
            <ul className="space-y-1 py-2">
              {d.techStack.map((t) => (
                <li key={`${t.category}-${t.technology}`} className="text-sm">
                  <span className="font-medium">{t.technology}</span>
                  <span className="text-muted-foreground"> ({t.category})</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title="Identifiers">
          <DetailRow label="Prospect ID" value={d.prospectId} />
          <DetailRow label="Company ID" value={d.companyId} />
          {member && (
            <DetailRow label="Added to list" value={new Date(member.addedAt).toLocaleString()} />
          )}
          <DetailRow
            label="Last updated"
            value={d.updatedAt ? new Date(d.updatedAt).toLocaleString() : undefined}
          />
        </Section>
      </div>
    </Sheet>
  );
}