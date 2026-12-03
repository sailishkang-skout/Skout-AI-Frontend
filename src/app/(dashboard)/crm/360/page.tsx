"use client";

import { SignalIcon } from "@/components/signals/signal-icon";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AccountBriefCard } from "@/components/proactive/account-brief-card";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, ChevronDown, StickyNote } from "lucide-react";
import { NextBestActionCard } from "@/components/crm/next-best-action-card";
import { SignalActionRail } from "@/components/crm/signal-action-rail";
import { CrmRecordPicker } from "@/components/crm/crm-record-picker";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatQueryError, useAuthReady, useApiFetch } from "@/lib/api-client";
import { useDexterPlatformApi } from "@/lib/dexter-platform";
import { useEnrichmentApi } from "@/lib/enrichment";
import { signalLabel, signalReasonText, timeAgoShort } from "@/lib/signals";
import { ACTIVITY_TYPE_ICON, ACTIVITY_TYPE_LABEL, dealStatusTone, formatMoney } from "@/lib/crm-display";
import type { Signal } from "@/types/api";
import type { ActivityType, Deal } from "@/types/crm";
import type { RegionalBriefFieldCategory, ResolvedBriefEntry, ResolvedBrief } from "@/lib/regional-brief";

interface TimelineActivity {
  id: string;
  activityType: string;
  subject: string | null;
  body: string | null;
  occurredAt: string;
}

// Evidence ledger interface from existing implementation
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

// SS-12: Evidence ledger helper functions — pure, so they live at module scope rather than
// being recreated (and passed down as new closures) on every render.
function getEvidenceStatus(item: EvidenceRow) {
  const now = new Date();
  let isExpiringSoon = false;
  try {
    const expiresAt = new Date(item.freshnessExpiresAt);
    if (!isNaN(expiresAt.getTime())) {
      const timeUntilExpiry = expiresAt.getTime() - now.getTime();
      isExpiringSoon = timeUntilExpiry < 24 * 60 * 60 * 1000; // Within 24 hours
    }
  } catch {
    isExpiringSoon = false;
  }
  const isLowConfidence = item.confidence < 0.7;
  return { isExpiringSoon, isLowConfidence, hasWarnings: isExpiringSoon || isLowConfidence };
}

function formatDate(dateStr: string | undefined | null) {
  if (!dateStr) return "Unknown date";
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return "Invalid date";
  }
}

function getStatusClasses(item: EvidenceRow) {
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
}

/**
 * A single evidence-backed attribute (e.g. "Domain", "Industry") with an expandable evidence
 * ledger. Hoisted to module scope (rather than defined inside Account360Page's render body, as
 * it originally was) so React sees a stable component type across renders — an inline
 * definition would count as a "new" component on every parent re-render, forcing React to
 * unmount/remount every instance and refire its internal useQuery each time.
 */
function EvidencePanel({
  attribute,
  label,
  value,
  companyId,
  isExpanded,
  onToggle,
  authReady,
  apiFetch,
}: {
  attribute: string;
  label: string;
  value?: string | number;
  companyId?: string;
  isExpanded: boolean;
  onToggle: (attribute: string) => void;
  authReady: boolean;
  apiFetch: ReturnType<typeof useApiFetch>;
}) {
  const { data: evidenceData } = useQuery<{ data: EvidenceRow[] }>({
    queryKey: ["evidence", "company", companyId, attribute],
    queryFn: async () => {
      if (!companyId) throw new Error("Missing company ID");
      return apiFetch<{ data: EvidenceRow[] }>(
        `/api/v1/evidence?entityType=company&entityId=${encodeURIComponent(companyId)}&attribute=${encodeURIComponent(attribute)}`
      );
    },
    enabled: authReady && Boolean(companyId) && isExpanded,
    staleTime: 30_000,
    retry: 1,
  });

  const evidence = evidenceData?.data || [];
  const hasWarnings = evidence.some((item) => getEvidenceStatus(item).hasWarnings);

  return (
    <div>
      <div className="flex items-center gap-1">
        <p className="text-xs font-semibold text-foreground">{label}</p>
        {hasWarnings && (
          <span className="inline-flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" title="Evidence has warnings" />
        )}
        {evidence.length > 0 && (
          <button onClick={() => onToggle(attribute)} className="ml-1 text-muted-foreground hover:text-foreground">
            <ChevronDown className={`h-3 w-3 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      <p>{value ?? "N/A"}</p>
      {isExpanded && evidence.length > 0 && (
        <div className="mt-2 space-y-2">
          {evidence.map((item) => {
            const statusClasses = getStatusClasses(item);
            const { isExpiringSoon, isLowConfidence } = getEvidenceStatus(item);
            return (
              <div key={item.id} className={`rounded-lg border p-2 text-xs ${statusClasses.border}`}>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <Badge className={statusClasses.badge}>{item.source.replace(/_/g, " ")}</Badge>
                  <span>Confidence: {Math.round(item.confidence * 100)}%</span>
                </div>
                <p className="text-muted-foreground">
                  {isExpiringSoon && "Expiring soon · "}
                  {isLowConfidence && "Low confidence · "}
                  Fresh until: {formatDate(item.freshnessExpiresAt)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** §8.4 — Account / Person 360 compose view. */
export default function Account360Page() {
  const authReady = useAuthReady();
  const api = useDexterPlatformApi();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = searchParams.get("mode") === "person" ? "person" : "account";
  const initialId = searchParams.get("id") ?? "";
  const [mode, setMode] = useState<"account" | "person">(initialMode);
  const [lookupId, setLookupId] = useState<string | null>(initialId || null);

  useEffect(() => {
    const nextMode = searchParams.get("mode") === "person" ? "person" : "account";
    const nextId = searchParams.get("id");
    setMode(nextMode);
    setLookupId(nextId);
  }, [searchParams]);

  function loadRecord(id: string, nextMode: "account" | "person" = mode) {
    setLookupId(id);
    const params = new URLSearchParams({ mode: nextMode, id });
    router.replace(`/crm/360?${params.toString()}`);
  }

  function switchMode(nextMode: "account" | "person") {
    setMode(nextMode);
    setLookupId(null);
    router.replace(`/crm/360?mode=${nextMode}`);
  }

  const account = useQuery({
    queryKey: ["account-360", lookupId],
    queryFn: () => api.getAccount360(lookupId!),
    enabled: authReady && mode === "account" && Boolean(lookupId),
  });

  const person = useQuery({
    queryKey: ["person-360", lookupId],
    queryFn: () => api.getPerson360(lookupId!),
    enabled: authReady && mode === "person" && Boolean(lookupId),
  });

  const active = mode === "account" ? account : person;
  const data = active.data?.data;

  const signals = useMemo(() => {
    if (!data || !("signals" in data) || !Array.isArray(data.signals)) return [] as Signal[];
    return data.signals as Signal[];
  }, [data]);

  const nbaTarget = useMemo(() => {
    if (!lookupId || !data) return null;
    if (mode === "person") return { entityType: "contact" as const, entityId: lookupId };
    const deals = "deals" in data && Array.isArray(data.deals) ? data.deals : [];
    const firstDeal = deals[0] as { id?: string } | undefined;
    if (firstDeal?.id) return { entityType: "deal" as const, entityId: String(firstDeal.id) };
    const committee =
      "buyingCommittee" in data && Array.isArray(data.buyingCommittee) ? data.buyingCommittee : [];
    const firstContact = committee[0] as { id?: string } | undefined;
    if (firstContact?.id) return { entityType: "contact" as const, entityId: String(firstContact.id) };
    return null;
  }, [data, lookupId, mode]);

  // The account/person's own resolvable prospect id — a company has no prospectId of its own,
  // so "Enrich Account", "Add to Sequence", and the signal action rail's enroll action all act
  // on its first known buying-committee contact. A deal id (nbaTarget's own priority) doesn't
  // work for sequence enrollment, so this is computed independently of nbaTarget.
  const targetProspectId = useMemo(() => {
    if (mode === "person") return lookupId;
    if (!data) return null;
    const committee = "buyingCommittee" in data && Array.isArray(data.buyingCommittee) ? data.buyingCommittee : [];
    const firstContact = committee[0] as { id?: string } | undefined;
    return firstContact?.id ? String(firstContact.id) : null;
  }, [data, lookupId, mode]);

  const companyDomain = useMemo(() => {
    if (mode !== "account" || !data) return null;
    return (data as unknown as { company?: { domain?: string } }).company?.domain ?? null;
  }, [data, mode]);

  const recordLabel =
    mode === "account"
      ? ((data as unknown as { company?: { name?: string } })?.company?.name ?? "this account")
      : ((data as unknown as { professionalFacts?: { fullName?: string } })?.professionalFacts?.fullName ?? "this person");

  // SS-12: Regional brief category labels
  const REGIONAL_CATEGORY_LABELS: Record<RegionalBriefFieldCategory, string> = {
    market_economics: "Market Economics",
    business_practice: "Business Practice & Etiquette",
    channel_policy: "Channel & Outreach Policy",
    telecom_requirements: "Telecom & Calling Requirements",
    data_compliance: "Data Compliance & Privacy",
    explainability: "Explainability & AI Policy",
  };

  const enrichmentApi = useEnrichmentApi();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Set<string>>(new Set());

  const toggleEvidence = (attribute: string) => {
    const newExpanded = new Set(expandedEvidence);
    if (newExpanded.has(attribute)) {
      newExpanded.delete(attribute);
    } else {
      newExpanded.add(attribute);
    }
    setExpandedEvidence(newExpanded);
  };

  const apiFetch = useApiFetch();

  /**
   * A workbook run always targets a static list (there's no "enrich one ad-hoc prospect"
   * endpoint), and sequence enrollment likewise reads a list's real "Run sequence" action on
   * the Lists page — so both "Enrich" and "Add to Sequence" here create a small single-purpose
   * list for the resolved contact and hand off to the page that already does the real work,
   * rather than guessing at a bespoke single-record flow.
   */
  const createSingleProspectList = useMutation({
    mutationFn: async (destination: "list" | "workbooks") => {
      if (!targetProspectId) throw new Error("no_resolvable_contact");
      const list = await enrichmentApi.createList(`${recordLabel} — ${new Date().toISOString().slice(0, 10)}`);
      await enrichmentApi.addToList(list.id, [targetProspectId]);
      return { listId: list.id, destination };
    },
    onSuccess: ({ listId, destination }) => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["lists"] });
      // "Add to Sequence" lands where the real "Run sequence" action already lives; "Enrich"
      // lands on Workbooks, where the new list (now with a real prospect count) is selectable
      // from the Target List dropdown.
      router.push(destination === "list" ? `/lists/${listId}` : "/enrichment/workbooks");
    },
    onError: (err) => {
      setActionError(
        err instanceof Error && err.message === "no_resolvable_contact"
          ? "No known contact for this account yet — add a buying-committee contact first."
          : "Something went wrong. Please try again."
      );
    },
  });

  return (
    <PageShell width="wide">
      <PageHeader
        title={mode === "account" ? "Account 360" : "Person 360"}
        description={
          mode === "account"
            ? "Buying committee, signals, deals and universal timeline for one account."
            : "Professional facts, inferred context, signals and next action for one person."
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div role="group" aria-label="Record type" className="flex gap-2">
            <Button variant={mode === "account" ? "default" : "secondary"} aria-pressed={mode === "account"} onClick={() => switchMode("account")}>
              Account
            </Button>
            <Button variant={mode === "person" ? "default" : "secondary"} aria-pressed={mode === "person"} onClick={() => switchMode("person")}>
              Person
            </Button>
          </div>
          <CrmRecordPicker
            key={mode}
            kind={mode === "account" ? "company" : "contact"}
            value={lookupId ?? ""}
            selectedLabel={data ? recordLabel : undefined}
            onChange={(id) => loadRecord(id, mode)}
            className="flex-1"
          />
        </CardContent>
      </Card>

      {!lookupId && (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            {mode === "account"
              ? "Choose an account to see its people, signals, deals and timeline."
              : "Choose a person to see their facts, signals and timeline."}
          </CardContent>
        </Card>
      )}

      {active.isLoading && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]" data-testid="account-360-loading">
          <Skeleton className="h-72 w-full rounded-lg" />
          <Skeleton className="h-72 w-full rounded-lg" />
        </div>
      )}

      {active.isError && (
        <Alert variant="error" onRetry={() => active.refetch()}>
          {formatQueryError(active.error, "360 load failed.")}
        </Alert>
      )}

      {data && (
        <div className="space-y-4">
          {/* Phase D / N4 — AI account brief, every claim citing its sources. */}
          {mode === "account" && lookupId && <AccountBriefCard companyId={lookupId} />}
          {/* Main Record Header Card */}
          <Card className="border-l-4 border-l-primary relative">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                  <CardTitle className="text-xl">
                    {mode === "account"
                      ? ((data as unknown as { company?: { name?: string } }).company?.name ?? "Account Profile")
                      : ((data as unknown as { professionalFacts?: { fullName?: string } }).professionalFacts?.fullName ?? "Person Profile")}
                  </CardTitle>
                  <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary capitalize">
                    {mode} 360 View
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {mode === "account" ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!companyDomain}
                        title={companyDomain ? undefined : "No known domain for this account yet"}
                        onClick={() => router.push(`/prospects/search?companyDomain=${encodeURIComponent(companyDomain!)}`)}
                      >
                        Find Contacts
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!targetProspectId || createSingleProspectList.isPending}
                        onClick={() => createSingleProspectList.mutate("workbooks")}
                      >
                        {createSingleProspectList.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                        Enrich Account
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!targetProspectId || createSingleProspectList.isPending}
                        onClick={() => createSingleProspectList.mutate("list")}
                      >
                        {createSingleProspectList.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                        Add to Sequence
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!targetProspectId || createSingleProspectList.isPending}
                        onClick={() => createSingleProspectList.mutate("workbooks")}
                      >
                        {createSingleProspectList.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                        Enrich Person
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {actionError && (
                <p className="mt-2 text-xs text-destructive">{actionError}</p>
              )}
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {mode === "account" ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {(() => {
                      const companyId = lookupId;
                      const company = (data as unknown as { company?: { domain?: string; industry?: string; employeeCount?: number; location?: string } }).company;
                      return (
                        <>
                          <EvidencePanel
                            attribute="domain"
                            label="Domain"
                            value={company?.domain}
                            companyId={companyId || undefined}
                            isExpanded={expandedEvidence.has("domain")}
                            onToggle={toggleEvidence}
                            authReady={authReady}
                            apiFetch={apiFetch}
                          />
                          <EvidencePanel
                            attribute="industry"
                            label="Industry"
                            value={company?.industry}
                            companyId={companyId || undefined}
                            isExpanded={expandedEvidence.has("industry")}
                            onToggle={toggleEvidence}
                            authReady={authReady}
                            apiFetch={apiFetch}
                          />
                          <EvidencePanel
                            attribute="employeeCount"
                            label="Employees"
                            value={company?.employeeCount}
                            companyId={companyId || undefined}
                            isExpanded={expandedEvidence.has("employeeCount")}
                            onToggle={toggleEvidence}
                            authReady={authReady}
                            apiFetch={apiFetch}
                          />
                          <EvidencePanel
                            attribute="country"
                            label="Location"
                            value={company?.location}
                            companyId={companyId || undefined}
                            isExpanded={expandedEvidence.has("country")}
                            onToggle={toggleEvidence}
                            authReady={authReady}
                            apiFetch={apiFetch}
                          />
                        </>
                      );
                    })()}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Title</p>
                    <p>{(data as unknown as { professionalFacts?: { title?: string } }).professionalFacts?.title ?? "N/A"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-foreground">Email</p>
                    <p>{(data as unknown as { professionalFacts?: { email?: string } }).professionalFacts?.email ?? "N/A"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-foreground">Company</p>
                    <p>{(data as unknown as { professionalFacts?: { companyName?: string } }).professionalFacts?.companyName ?? "N/A"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-foreground">Seniority</p>
                    <p>{(data as unknown as { professionalFacts?: { seniority?: string } }).professionalFacts?.seniority ?? "N/A"}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0 space-y-4">
              {/* Account View: Buying Committee & Influence Map */}
              {mode === "account" && "buyingCommittee" in data && Array.isArray(data.buyingCommittee) && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center justify-between">
                      <span>Buying Committee &amp; Influence Map</span>
                      <span className="text-xs font-normal text-muted-foreground">{data.buyingCommittee.length} Stakeholders</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {data.buyingCommittee.map((member: { id: string; fullName: string; title: string; role: string; email?: string }) => (
                        <div key={member.id} className="min-w-0 space-y-1 rounded-lg border bg-card p-3 shadow-sm">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-semibold text-foreground">{member.fullName}</p>
                            <span className="rounded bg-secondary px-2 py-0.5 text-[10px] font-medium text-secondary-foreground">
                              {member.role}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">{member.title}</p>
                          {member.email && (
                        <p className="truncate text-xs text-muted-foreground" title={member.email}>
                          {member.email}
                        </p>
                      )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* SS-12: Regional Intelligence Section */}
              {(mode === "account" || mode === "person") && (() => {
                const location = data?.company?.location;
                const regionalIntelligence = data?.regionalIntelligence;
                const regionalIntel = regionalIntelligence?.entries;
                if (!location || !regionalIntel || !Array.isArray(regionalIntel) || regionalIntel.length === 0) return null;

                return (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center justify-between">
                        <span>Regional Intelligence for {location}</span>
                        <span className="text-xs font-normal text-muted-foreground">{regionalIntel.length} insights</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid gap-4 sm:grid-cols-2">
                        {regionalIntel.map((intel, index) => (
                          <div key={index} className="rounded-lg border p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                {REGIONAL_CATEGORY_LABELS[intel.fieldCategory] || intel.fieldCategory}
                              </p>
                              <Badge className={`text-[10px] ${intel.confidence >= 0.7 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"}`}>
                                {Math.round(intel.confidence * 100)}% confidence
                              </Badge>
                            </div>
                            <p className="text-sm font-medium">{intel.content.summary}</p>
                            {intel.content.details.length > 0 && (
                              <ul className="text-xs text-muted-foreground space-y-1">
                                {intel.content.details.map((detail, i) => (
                                  <li key={i}>• {detail}</li>
                                ))}
                              </ul>
                            )}
                            <div className="flex items-center gap-2 mt-2 text-[10px] text-muted-foreground">
                              <span>Source: {intel.source}</span>
                              <span>·</span>
                              <span>Effective: {new Date(intel.effectiveDate).toLocaleDateString()}</span>
                              {intel.isStale && <span className="text-amber-600">· Stale</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                );
              })()}

              {/* Person View: Professional Facts vs Inferred Context */}
              {mode === "person" && "professionalFacts" in data && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Verified Professional Facts</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      <div className="flex justify-between border-b pb-1">
                        <span className="text-muted-foreground">Full Name:</span>
                        <span className="font-semibold">{(data as unknown as { professionalFacts?: { fullName?: string } }).professionalFacts?.fullName}</span>
                      </div>
                      <div className="flex justify-between border-b pb-1">
                        <span className="text-muted-foreground">Work Email:</span>
                        <span className="font-semibold">{(data as unknown as { professionalFacts?: { email?: string } }).professionalFacts?.email ?? "Unverified"}</span>
                      </div>
                      <div className="flex justify-between border-b pb-1">
                        <span className="text-muted-foreground">Title:</span>
                        <span className="font-semibold">{(data as unknown as { professionalFacts?: { title?: string } }).professionalFacts?.title ?? "Unverified"}</span>
                      </div>
                      <div className="flex justify-between border-b pb-1">
                        <span className="text-muted-foreground">Company Domain:</span>
                        <span className="font-semibold">{(data as unknown as { professionalFacts?: { companyDomain?: string } }).professionalFacts?.companyDomain ?? "N/A"}</span>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Inferred Intent &amp; Activity Context</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-xs">
                      <div className="flex justify-between border-b pb-1">
                        <span className="text-muted-foreground">Intent Signals Recorded:</span>
                        <span className="font-semibold">{(data as unknown as { inferredContext?: { signalsCount?: number } }).inferredContext?.signalsCount ?? 0} Signals</span>
                      </div>
                      <div className="flex justify-between border-b pb-1">
                        <span className="text-muted-foreground">Timeline Activity Touchpoints:</span>
                        <span className="font-semibold">{(data as unknown as { inferredContext?: { activityCount?: number } }).inferredContext?.activityCount ?? 0} Touchpoints</span>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {signals.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center justify-between">
                      <span>Live Signals</span>
                      <span className="text-xs font-normal text-muted-foreground">{signals.length} on record</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="divide-y divide-border">
                      {signals.map((signal) => {
                        const confidencePct = signal.confidence != null ? Math.round(signal.confidence * 100) : null;
                        return (
                          <li key={signal.id} className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0">
                            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs">
                              <SignalIcon type={signal.signalType} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-medium">{signalLabel(signal.signalType)}</span>
                                <span className="text-xs text-muted-foreground">· {timeAgoShort(signal.observedAt ?? signal.detectedAt)}</span>
                                {confidencePct != null && (
                                  <Badge tone="default" className="text-[10px]">
                                    {confidencePct}% confidence
                                  </Badge>
                                )}
                                {signal.source && (
                                  <Badge tone="muted" className="text-[10px]">
                                    {signal.source}
                                  </Badge>
                                )}
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">{signalReasonText(signal)}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </CardContent>
                </Card>
              )}

            </div>
            <div className="min-w-0 space-y-4">
              {nbaTarget && (
                <NextBestActionCard entityType={nbaTarget.entityType} entityId={nbaTarget.entityId} />
              )}
              <SignalActionRail signals={signals} enrollProspectId={targetProspectId} />

              {/* Deals Section */}
              {"deals" in data && Array.isArray(data.deals) && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Deals ({data.deals.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {data.deals.length === 0 && <p className="text-sm text-muted-foreground">No deals with this account yet.</p>}
                    {(data.deals as Deal[]).map((d) => (
                      <Link
                        key={d.id}
                        href={`/crm/deals/${d.id}`}
                        className="block rounded-md border p-3 text-sm transition-colors hover:border-border-strong hover:bg-accent/40"
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="min-w-0 font-medium">{d.name}</span>
                          <Badge tone={dealStatusTone(d.status)} className="shrink-0 capitalize">
                            {d.status}
                          </Badge>
                        </span>
                        <span className="mt-1 block tabular-nums text-muted-foreground">
                          {d.amount === null ? "No amount" : formatMoney(Number(d.amount), d.currency)}
                        </span>
                      </Link>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Universal Chronological Timeline Feed */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Timeline</CardTitle>
                </CardHeader>
                <CardContent>
                  {Array.isArray(data.timeline) && data.timeline.length > 0 ? (
                    <ol className="space-y-3">
                      {(data.timeline as TimelineActivity[]).map((act) => {
                        const Icon = ACTIVITY_TYPE_ICON[act.activityType as ActivityType] ?? StickyNote;
                        return (
                          <li key={act.id} className="flex items-start gap-3 border-b pb-3 text-sm last:border-b-0 last:pb-0">
                            <span className="mt-0.5 shrink-0 rounded-full bg-primary/10 p-1.5 text-primary">
                              <Icon className="h-3.5 w-3.5" aria-hidden />
                            </span>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="font-medium">
                                {act.subject ?? ACTIVITY_TYPE_LABEL[act.activityType as ActivityType] ?? act.activityType.replace(/_/g, " ")}
                              </p>
                              {act.body && <p className="line-clamp-3 break-words text-muted-foreground">{act.body}</p>}
                              <p className="text-xs text-muted-foreground">{new Date(act.occurredAt).toLocaleDateString()}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}