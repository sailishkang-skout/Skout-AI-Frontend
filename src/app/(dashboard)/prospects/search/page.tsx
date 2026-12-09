"use client";

import { parsePhoneSkip } from "@/lib/phone-gate";
import { AddProspectsMenu } from "@/components/prospects/add-prospects-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, LayoutGrid, Rows3, Search as SearchIcon } from "lucide-react";
import { GuideLink } from "@/components/guides/guide-link";
import { DemoBanner } from "@/components/layout/demo-banner";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiError, formatQueryError, useApiFetch, useAuthReady } from "@/lib/api-client";
import { Skeleton } from "@/components/ui/skeleton";
import { handleCreditsError, useCreditGuard, useCreditsModal } from "@/components/credits/insufficient-credits-modal";
import { useEnrichmentApi, syncCreditsAfterEnrich, upsertJobFromEnrichResponse } from "@/lib/enrichment";
import { useIcpApi, useRedirectToIcpSetup } from "@/lib/icp";
import { EMPTY_FILTER_DRAFT, type FilterDraft } from "@/lib/search-constants";
import { buildApiFilters, fromApiFilters } from "@/lib/build-api-filters";
import { mergeServerFilters } from "@/lib/search-sync";
import { clearFilterField, describeSearch, type SearchChip } from "@/lib/search-summary";
import { isIcpConfigured } from "@/lib/scoring";
import { cn } from "@/lib/utils";
import { buildFilterSections } from "@/components/prospects/prospect-filter-sidebar";
import { ProspectDetailSheet } from "@/components/prospects/prospect-detail-sheet";
import { CommandBar } from "@/components/prospects/search/command-bar";
import { FilterDock } from "@/components/prospects/search/filter-dock";
import { AllFiltersDialog } from "@/components/prospects/search/all-filters-dialog";
import { tokensFor } from "@/components/prospects/search/filter-tokens";
import { ProspectResults, type RevealKind, type RevealState } from "@/components/prospects/search/prospect-results";
import { RecentSearches, type RecentSearchView } from "@/components/prospects/search/recent-searches";
import { SelectionDock } from "@/components/prospects/search/selection-dock";
import type { ProspectSnapshotInput, ProspectSummary, SearchProspectsResponse } from "@/types/api";
import { useFeatureOn } from "@/lib/access";
import { useWorkbookAccess } from "@/lib/workbook-access";
import { useWorkbookImportApi } from "@/lib/workbooks-v2-import";
import { MAX_CHOSEN, additionSummary, useWorkbookProspectsApi } from "@/lib/workbooks-v2-prospects";
import { explainError } from "@/lib/workbooks-v2-errors";

/** People per page. Each further page is its own search. */
const PAGE_SIZES = [10, 25, 50] as const;

/** A re-run of a stored search. Its filters go out exactly as stored, so the server can match its hash. */
type RecentRun = { id: string; filters: Record<string, unknown> };

type RecentSearchItem = Omit<RecentSearchView, "label">;

const VIEW_KEY = "skout.prospectSearch.view";

export default function ProspectSearchPage() {
  const api = useApiFetch();
  const authReady = useAuthReady();
  const enrichmentApi = useEnrichmentApi();
  const icpApi = useIcpApi();
  const { redirectToIcpSetup } = useRedirectToIcpSetup();
  const { showInsufficientCredits } = useCreditsModal();
  const requireCredits = useCreditGuard();
  const queryClient = useQueryClient();
  // Nothing is sent to the API while the user types or ticks filters. `query` and `draftFilters`
  // are edit buffers; `submitted` is what the last Search actually ran with, and it is the only
  // thing the search query is keyed on. Every search can cost provider credits, so it only runs
  // when the user presses Search (or Enter, or Apply in a filter).
  const searchParams = useSearchParams();
  const router = useRouter();
  // The command palette's "Search all prospects" opens ?q=… . Seeding the first search from it runs
  // that one search instead of the default search plus a second one.
  const deepLinkQuery = searchParams.get("q")?.trim() ?? "";
  const [query, setQuery] = useState(deepLinkQuery);
  const [draftFilters, setDraftFilters] = useState<FilterDraft>(EMPTY_FILTER_DRAFT);
  const [submitted, setSubmitted] = useState<{ query: string; filters: FilterDraft; recent?: RecentRun }>({
    query: deepLinkQuery,
    filters: EMPTY_FILTER_DRAFT,
  });
  // Filters the server inferred from the free-text query and mirrored into the filters. They are
  // part of the search that already ran, so they must not count as unapplied edits.
  const [syncedFilters, setSyncedFilters] = useState<string | null>(null);
  // The submitted text the API fully turned into filters; it no longer counts as pending text.
  const [consumedQuery, setConsumedQuery] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [enriched, setEnriched] = useState<Record<string, RevealState | undefined>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [allFiltersOpen, setAllFiltersOpen] = useState(false);
  const [view, setView] = useState<"table" | "cards">("table");

  // Table/Cards is a per-viewer preference; storage can be unavailable (private mode), so it is optional.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(VIEW_KEY) === "cards") setView("cards");
    } catch {
      // keep the default
    }
  }, []);
  const changeView = (next: "table" | "cards") => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // not persisted; still applies for this visit
    }
  };

  // Every search can cost credits, so nothing runs until the user asks for one.
  const [searched, setSearched] = useState(Boolean(deepLinkQuery));
  const runSearch = (nextQuery: string, nextFilters: FilterDraft, recent?: RecentRun) => {
    setSearched(true);
    setSubmitted({ query: nextQuery.trim(), filters: nextFilters, recent });
    setSyncedFilters(null);
    setConsumedQuery(null);
    setPage(1);
  };
  const runRecent = (item: RecentSearchView) => {
    const filters = fromApiFilters(item.filters);
    const text = item.rerunQuery ?? "";
    setQuery(text);
    setDraftFilters(filters);
    // 25 is the largest page that can still be free.
    setPageSize(25);
    setSearched(true);
    setSubmitted({ query: text, filters, recent: { id: item.id, filters: item.filters } });
    setSyncedFilters(null);
    setConsumedQuery(null);
    setPage(1);
  };
  // Pressing Search with nothing edited since a re-run is still that re-run: keep its id and its
  // stored filters, since rebuilding the filters from the controls can change the hash.
  const submitSearch = () => runSearch(query, draftFilters, isDirty ? undefined : submitted.recent);
  const clearSearch = () => {
    setQuery("");
    setDraftFilters(EMPTY_FILTER_DRAFT);
    setSubmitted({ query: "", filters: EMPTY_FILTER_DRAFT });
    setSyncedFilters(null);
    setConsumedQuery(null);
    setPage(1);
    setSearched(false);
    // Back on the start screen: the list (and its Free tags) must be current.
    void queryClient.invalidateQueries({ queryKey: ["search", "recent"] });
  };
  const removeToken = (key: SearchChip["key"]) => {
    if (key === "query") return;
    const next = clearFilterField(draftFilters, key);
    setDraftFilters(next);
    runSearch(query, next);
  };
  const toggleDedupe = () => {
    const next = { ...draftFilters, excludeDuplicates: !draftFilters.excludeDuplicates };
    setDraftFilters(next);
    runSearch(query, next);
  };
  const isDirty =
    query.trim() !== (consumedQuery === submitted.query ? "" : submitted.query) ||
    JSON.stringify(draftFilters) !== (syncedFilters ?? JSON.stringify(submitted.filters));

  const sections = buildFilterSections(draftFilters, setDraftFilters);
  const tokens = tokensFor(draftFilters, sections);

  const [detailProspect, setDetailProspect] = useState<ProspectSummary | null>(null);
  const deepLinkProspectId = searchParams.get("prospectId");
  const deepLinkCompanyDomain = searchParams.get("companyDomain");

  // Account 360's "Find Contacts" action deep-links here with the account's domain — seed the
  // existing companyDomain filter once on mount rather than requiring the user to re-enter it.
  useEffect(() => {
    if (!deepLinkCompanyDomain) return;
    const next = { ...EMPTY_FILTER_DRAFT, companyDomain: deepLinkCompanyDomain };
    setDraftFilters(next);
    setSubmitted({ query: "", filters: next });
    setSearched(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkCompanyDomain]);

  // Same link followed while this page is already open.
  useEffect(() => {
    if (!deepLinkQuery) return;
    // One search per link: reloading the page must not repeat it.
    const url = new URL(window.location.href);
    url.searchParams.delete("q");
    window.history.replaceState(null, "", url);
    if (deepLinkQuery === submitted.query) return;
    setQuery(deepLinkQuery);
    setDraftFilters(EMPTY_FILTER_DRAFT);
    runSearch(deepLinkQuery, EMPTY_FILTER_DRAFT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkQuery]);

  // R17.3 — notification "alert links directly to the account/signal detail" deep link: open
  // the detail sheet for a prospect that isn't necessarily in the current search results.
  useEffect(() => {
    if (!deepLinkProspectId || !authReady) return;
    let cancelled = false;
    api<ProspectSummary>(`/api/v1/search/prospects/${deepLinkProspectId}`)
      .then((prospect) => {
        if (!cancelled) setDetailProspect(prospect);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deepLinkProspectId, authReady]);
  const [scoreOverrides, setScoreOverrides] = useState<Record<string, number>>({});
  const [addedMsg, setAddedMsg] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [scoreError, setScoreError] = useState<string | null>(null);

  const icp = useQuery({
    queryKey: ["icp"],
    queryFn: icpApi.get,
    enabled: authReady,
  });

  const icpReady = isIcpConfigured(icp.data?.config);

  const recent = useQuery({
    queryKey: ["search", "recent"],
    queryFn: () => api<{ items: RecentSearchItem[] }>("/api/v1/search/recent"),
    enabled: authReady,
    refetchOnWindowFocus: true,
  });
  const recentItems: RecentSearchView[] = useMemo(
    () =>
      (recent.data?.items ?? []).map((item) => ({
        ...item,
        label:
          item.queryText ||
          describeSearch("", fromApiFilters(item.filters))
            .map((c) => `${c.label}: ${c.value}`)
            .join(" · ") ||
          "All prospects",
      })),
    [recent.data]
  );
  const removeRecent = useMutation({
    mutationFn: (id: string) => api<void>(`/api/v1/search/recent/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["search", "recent"] }),
  });

  const search = useQuery({
    queryKey: ["prospects", "search", submitted, page, pageSize],
    queryFn: async () => {
      const data = await api<SearchProspectsResponse>("/api/v1/search/prospects", {
        method: "POST",
        body: JSON.stringify({
          query: submitted.query || undefined,
          // A recent search goes out with its stored filters untouched; rebuilding them could change
          // the hash and the re-run would be charged.
          filters: submitted.recent ? submitted.recent.filters : buildApiFilters(submitted.filters),
          page,
          pageSize,
          // Only a first page of at most 25 can be free; never send an id that cannot be honoured.
          recentSearchId: submitted.recent && page === 1 && pageSize <= 25 ? submitted.recent.id : undefined,
        }),
      });
      if ((data.creditsUsed ?? 0) > 0) syncCreditsAfterEnrich(queryClient, data.creditsUsed ?? 0);
      if (page === 1) void queryClient.invalidateQueries({ queryKey: ["search", "recent"] });
      return data;
    },
    enabled: authReady && searched,
    placeholderData: (prev) => prev,
    // A refocus must not re-run a search that may already have cost provider credits.
    refetchOnWindowFocus: false,
    staleTime: 5 * 60_000,
  });

  // Mirror the filters the search ran with (including any the API read from typed text) back into
  // the filters (display only: the search that produced them already ran, so this must not run
  // another one).
  useEffect(() => {
    const parsed = search.data?.filters;
    if (!parsed) return;
    const next = mergeServerFilters(draftFilters, parsed as Record<string, unknown>);
    if (next) {
      setDraftFilters(next);
      setSyncedFilters(JSON.stringify(next));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.data?.filters]);

  // When the API turned the whole sentence into filters, the tokens now say everything it said, so
  // the box is cleared. Keeping the text would read it again on the next search and bring back a
  // token the user had just removed.
  useEffect(() => {
    if (!search.data?.queryConsumed || !submitted.query) return;
    setQuery((q) => (q.trim() === submitted.query ? "" : q));
    setConsumedQuery(submitted.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.data]);

  const lists = useQuery({
    queryKey: ["lists"],
    queryFn: enrichmentApi.listLists,
    enabled: authReady,
  });

  const results = useMemo(
    () => (searched ? search.data?.results : undefined) ?? [],
    [searched, search.data]
  );
  const prospectIds = useMemo(() => results.map((p) => p.prospectId), [results]);

  const storedScores = useQuery({
    queryKey: ["scores", prospectIds],
    queryFn: async () => {
      const res = await enrichmentApi.lookupScores(prospectIds);
      return res.scores;
    },
    enabled: authReady && prospectIds.length > 0,
  });

  const scores = useMemo(() => {
    const base = { ...storedScores.data };
    for (const p of results) {
      if (p.icpScore != null && !base[p.prospectId]) {
        base[p.prospectId] = {
          prospectId: p.prospectId,
          score: p.icpScore,
          priority: p.outreachReadiness ?? null,
          reasoning: p.painPoints?.length ? `Pain: ${p.painPoints.join(", ")}` : null,
          scoredAt: "",
        };
      }
    }
    for (const [id, score] of Object.entries(scoreOverrides)) {
      base[id] = { prospectId: id, score, priority: null, reasoning: null, scoredAt: "" };
    }
    return base;
  }, [storedScores.data, scoreOverrides, results]);

  const scoreOf = (p: ProspectSummary): number | undefined => p.fitScore ?? scores?.[p.prospectId]?.score;

  const toSnapshot = (p: ProspectSummary): ProspectSnapshotInput => ({
    prospectId: p.prospectId,
    companyId: p.companyId,
    fullName: p.fullName,
    title: p.title,
    seniority: p.seniority,
    industry: p.industry,
    country: p.country,
    companyDomain: p.companyDomain,
    companyName: p.companyName,
    linkedinUrl: p.linkedinUrl,
    employeeCount: p.employeeCount,
  });

  const toggleSelect = (id: string) => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Page-scoped: adds/removes only this page's rows from the (possibly cross-page) selection,
  // instead of replacing the whole Set — replacing it would silently drop selections made on
  // other pages whenever this page's row count happened to match the total selected count.
  const allOnPageSelected = results.length > 0 && results.every((p) => selected.has(p.prospectId));
  const selectAll = () => {
    setSelected((cur) => {
      const next = new Set(cur);
      if (allOnPageSelected) {
        for (const p of results) next.delete(p.prospectId);
      } else {
        for (const p of results) next.add(p.prospectId);
      }
      return next;
    });
  };

  const enrich = useMutation({
    mutationFn: (p: ProspectSummary) =>
      enrichmentApi.enrichProspect(p.prospectId, toSnapshot(p), ["company", "email", "validation"]),
    onSuccess: (data, p) => {
      syncCreditsAfterEnrich(queryClient, data.creditsUsed);
      upsertJobFromEnrichResponse(queryClient, data, p.prospectId, [
        "company",
        "email",
        "validation",
      ]);
      setEnriched((cur) => ({
        ...cur,
        [p.prospectId]: {
          ...cur[p.prospectId],
          email: data.results.find((r) => r.field === "email")?.value ?? cur[p.prospectId]?.email,
          status: data.results.find((r) => r.field === "email_status")?.value ?? cur[p.prospectId]?.status,
          failed: data.status === "failed",
        },
      }));
    },
    onError: (err, p) => {
      if (handleCreditsError(err, showInsufficientCredits)) return;
      setEnriched((cur) => ({ ...cur, [p.prospectId]: { ...cur[p.prospectId], failed: true } }));
    },
  });

  // Contact details are only looked up (and billed) when the user asks for one.
  const reveal = useMutation({
    mutationFn: ({ p, kind, bypassPhoneGate }: { p: ProspectSummary; kind: RevealKind; bypassPhoneGate?: boolean }) =>
      enrichmentApi.enrichProspect(
        p.prospectId,
        toSnapshot(p),
        kind === "email" ? ["email", "validation"] : ["phone"],
        bypassPhoneGate ? { bypassPhoneGate: true } : undefined
      ),
    onSuccess: (data, { p, kind }) => {
      const fields: ("email" | "validation" | "phone")[] = kind === "email" ? ["email", "validation"] : ["phone"];
      syncCreditsAfterEnrich(queryClient, data.creditsUsed);
      upsertJobFromEnrichResponse(queryClient, data, p.prospectId, fields);
      const result = data.results.find((r) => r.field === kind);
      const value = result?.value;
      const skip = kind === "phone" ? parsePhoneSkip(result) : null;
      const skipped = skip != null;
      const phoneGate = skip && "phoneGate" in skip ? skip.phoneGate : undefined;
      const phoneSkipReason = skip && "phoneSkipReason" in skip ? skip.phoneSkipReason : undefined;
      setEnriched((cur) => {
        const prev = cur[p.prospectId];
        return {
          ...cur,
          [p.prospectId]: {
            ...prev,
            ...(kind === "email"
              ? { email: value ?? prev?.email, status: data.results.find((r) => r.field === "email_status")?.value ?? prev?.status }
              : { phone: value ?? prev?.phone, phoneGate, phoneSkipReason, phoneFailed: false }),
            failed: false,
            tried: { ...prev?.tried, [kind]: skipped ? prev?.tried?.[kind] : true },
          },
        };
      });
    },
    onError: (err, { p, kind }) => {
      if (handleCreditsError(err, showInsufficientCredits)) return;
      setEnriched((cur) => ({
        ...cur,
        [p.prospectId]: kind === "phone" ? { ...cur[p.prospectId], phoneFailed: true } : { ...cur[p.prospectId], failed: true },
      }));
    },
  });

  const handleReveal = (p: ProspectSummary, kind: RevealKind) => {
    if (redirectToIcpSetup("/prospects/search")) return;
    if (!requireCredits(1)) return;
    reveal.mutate({ p, kind });
  };

  const handleRevealAnyway = (p: ProspectSummary) => {
    if (redirectToIcpSetup("/prospects/search")) return;
    if (!requireCredits(1)) return;
    reveal.mutate({ p, kind: "phone", bypassPhoneGate: true });
  };

  const handleEnrich = (p: ProspectSummary) => {
    if (redirectToIcpSetup("/prospects/search")) return;
    if (!requireCredits(1)) return;
    enrich.mutate(p);
  };

  const handleScore = (p: ProspectSummary) => {
    // Scoring is free unless a live AI call is made; the server reports what it charged.
    scoreLead.mutate(p);
  };

  const scoreLead = useMutation({
    mutationFn: (p: ProspectSummary) => enrichmentApi.scoreProspect(toSnapshot(p)),
    onSuccess: (data) => {
      setScoreError(null);
      syncCreditsAfterEnrich(queryClient, data.creditsUsed ?? 0);
      setScoreOverrides((cur) => ({ ...cur, [data.prospectId]: data.icpScore }));
      void storedScores.refetch();
    },
    onError: (err) => {
      if (handleCreditsError(err, showInsufficientCredits)) return;
      if (err instanceof ApiError && err.status === 400) {
        setScoreError("Set up your ICP before scoring leads.");
      } else {
        setScoreError("Could not score this lead.");
      }
    },
  });

  const addToList = useMutation({
    // `selected` already holds prospectIds accumulated across every page the user selected
    // from — do not filter it through `results` (the current page only), or selections made
    // on other pages silently get dropped from the request.
    mutationFn: (listId: string) => enrichmentApi.addToList(listId, Array.from(selected)),
    onSuccess: (list) => {
      setAddError(null);
      setAddedMsg(`Added ${selected.size} to "${list.name}"`);
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["lists"] });
      setTimeout(() => setAddedMsg(null), 4000);
    },
    onError: (err) => {
      setAddedMsg(null);
      setAddError(formatQueryError(err, "Couldn't add prospects to that list."));
    },
  });

  // WB2-021 — "Add to workbook": offered when the workspace has Workbooks V2 and this person may edit it.
  const workbooksV2 = useFeatureOn("workbooks_v2");
  const { canEdit: canEditWorkbooks } = useWorkbookAccess();
  const canAddToWorkbook = workbooksV2 && canEditWorkbooks;
  const workbookImportApi = useWorkbookImportApi();
  const workbookProspectsApi = useWorkbookProspectsApi();
  const workbooks = useQuery({
    queryKey: ["workbooks-v2"],
    queryFn: () => workbookImportApi.workbooks(),
    enabled: authReady && canAddToWorkbook && selected.size > 0,
  });
  const [workbookNote, setWorkbookNote] = useState<(ReturnType<typeof additionSummary> & { workbookId?: string }) | null>(null);
  const addToWorkbook = useMutation({
    mutationFn: async (workbook: { id: string; name: string }) => {
      const ids = Array.from(selected);
      if (ids.length > MAX_CHOSEN) throw new Error(`Choose at most ${MAX_CHOSEN.toLocaleString("en-US")} people at a time.`);
      const item = await workbookProspectsApi.add(workbook.id, { type: "search" }, { prospectIds: ids });
      return { item, chosen: ids.length, workbook };
    },
    onMutate: () => setWorkbookNote(null),
    onSuccess: ({ item, chosen, workbook }) => {
      setWorkbookNote({ ...additionSummary(item, chosen, workbook.name), workbookId: workbook.id });
      // A failed addition keeps the selection, so it can be sent again; nobody is added twice.
      if (item.status !== "failed") setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["workbooks-v2"] });
    },
    onError: (err) => {
      const message = err instanceof ApiError ? explainError(err, "Couldn't add prospects to that workbook.") : (err as Error).message;
      setWorkbookNote({ tone: "error", text: message || "Couldn't add prospects to that workbook." });
    },
  });

  // ADI-15 (§4, §10.1) — "Enrich" carries the selection into a workbook run instead of
  // landing on an empty one. A workbook run always targets a list (there's no workbook-run
  // path that accepts raw prospectIds without one), so this adds the selection to the chosen
  // list first, then hands the same list + prospectIds to the Workbooks page as a prefill.
  const enrichSelected = useMutation({
    mutationFn: async (listId: string) => {
      const ids = Array.from(selected);
      await enrichmentApi.addToList(listId, ids);
      return { listId, ids };
    },
    onSuccess: ({ listId, ids }) => {
      setAddError(null);
      setSelected(new Set());
      queryClient.invalidateQueries({ queryKey: ["lists"] });
      router.push(`/enrichment/workbooks?listId=${listId}&prospectIds=${ids.join(",")}`);
    },
    onError: (err) => {
      setAddedMsg(null);
      setAddError(formatQueryError(err, "Couldn't prepare these prospects for enrichment."));
    },
  });

  const total = search.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const loading = searched ? !authReady || search.isLoading : false;

  return (
    <PageShell data-testid="page-prospect-search">
      <PageHeader
        title="Prospect search"
        description="Find people, score them against your ICP, enrich contacts, and add them to lists."
        actions={
          <>
            <GuideLink slug="search-icp" label="Search & ICP guide" />
            <AddProspectsMenu />
          </>
        }
      />

      <DemoBanner />

      {!icp.isLoading && !icpReady && (
        <Alert variant="warning">
          ICP is not configured — scoring is disabled until you set it up.{" "}
          <Link href="/settings/icp" className="font-medium underline underline-offset-2">
            ICP settings
          </Link>{" "}
          or{" "}
          <Link href="/onboarding" className="font-medium underline underline-offset-2">
            setup wizard
          </Link>
          .
        </Alert>
      )}

      {scoreError && <Alert variant="warning">{scoreError}</Alert>}

      <section className="space-y-3 rounded-2xl border border-border bg-card/40 p-4 sm:p-5">
        <CommandBar
          query={query}
          onQueryChange={setQuery}
          onSubmit={submitSearch}
          tokens={tokens}
          onRemoveToken={removeToken}
          onClearAll={clearSearch}
          isFetching={search.isFetching}
          isDirty={isDirty}
        />
        <FilterDock sections={sections} draft={draftFilters} onApply={submitSearch} onOpenAll={() => setAllFiltersOpen(true)} />
      </section>

      <section className="relative" aria-label="Results">
        {searched ? (
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <div>
            {/* Totals are deliberately not shown: they describe what we have indexed, not the market. */}
            <h2 className="font-serif text-3xl leading-tight tracking-[-0.01em]">People who match your search</h2>
            <p className="mt-1 text-[13px] text-muted-foreground" role="status">
              {loading ? "Finding people…" : "Open a profile to score it, find contact details, or add it to a list."}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            {/* Changing it re-runs the search, which costs credits, so it waits for a first search. */}
            <span className={cn("items-center gap-2 text-xs text-muted-foreground", searched ? "inline-flex" : "hidden")}>
              <button
                type="button"
                role="switch"
                aria-checked={draftFilters.excludeDuplicates}
                aria-label="Exclude duplicate contacts"
                onClick={toggleDedupe}
                className={cn(
                  "relative h-5 w-[34px] shrink-0 rounded-full transition-colors",
                  draftFilters.excludeDuplicates ? "bg-primary" : "bg-border"
                )}
              >
                <span
                  className={cn(
                    "absolute top-[3px] h-3.5 w-3.5 rounded-full bg-white transition-all",
                    draftFilters.excludeDuplicates ? "left-[17px]" : "left-[3px]"
                  )}
                />
              </button>
              Exclude duplicates
            </span>
            {results.length > 0 && (
              <Button type="button" variant="ghost" size="sm" onClick={selectAll}>
                {allOnPageSelected ? "Clear this page" : "Select this page"}
              </Button>
            )}
            <div className="inline-flex rounded-lg bg-muted p-[3px]" role="group" aria-label="View">
              {(
                [
                  ["table", "Table", Rows3],
                  ["cards", "Cards", LayoutGrid],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  onClick={() => changeView(key)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold",
                    view === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
            <select
              className="h-8 rounded-lg border border-border bg-background px-2 text-sm"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n} / page
                </option>
              ))}
            </select>
          </div>
        </div>

        ) : null}

        {addedMsg && (
          <p
            role="status"
            className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400"
          >
            <Check className="h-4 w-4" />
            {addedMsg}
          </p>
        )}
        {addError && (
          <Alert variant="error" className="mb-3">
            {addError}
          </Alert>
        )}

        {authReady && search.error && (
          <Alert variant="error" title="Search unavailable" className="mb-4" dismissible onRetry={() => search.refetch()}>
            We couldn&apos;t complete your search. Please try again.
          </Alert>
        )}

        {!searched && (!authReady || recent.isPending || (recent.data?.items.length ?? 0) > 0) ? (
          !authReady || recent.isPending ? (
            <Skeleton className="h-40 w-full rounded-2xl" />
          ) : (
            <RecentSearches items={recentItems} onRun={runRecent} onRemove={(id) => removeRecent.mutate(id)} />
          )
        ) : !searched ? (
          <div className="relative overflow-hidden rounded-2xl border border-border bg-card px-6 py-14 text-center sm:py-20">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,hsl(var(--primary)/0.14),transparent_70%)]" />
            <div className="relative mx-auto flex max-w-xl flex-col items-center">
              <p className="font-serif text-6xl leading-none tracking-[-0.02em] text-primary sm:text-7xl">850M+</p>
              <p className="mt-2 text-sm font-medium uppercase tracking-[0.14em] text-muted-foreground">profiles to search</p>
              <h2 className="mt-8 font-serif text-3xl leading-tight tracking-[-0.01em]">Begin your prospecting journey with us</h2>
              <p className="mt-3 text-sm text-muted-foreground" role="status">
                Describe who you&apos;re looking for, or pick filters above, then press Search. Nothing is searched, and no credits are used, until you do.
              </p>
              <ol className="mt-8 grid w-full gap-3 text-left sm:grid-cols-3">
                {[
                  ["Describe", "A role, company, place or skill, in your own words."],
                  ["Refine", "Narrow it with filters for seniority, size and more."],
                  ["Act", "Score against your ICP, find contacts, add to a list."],
                ].map(([step, text], i) => (
                  <li key={step} className="rounded-xl border border-border/70 bg-background/40 p-3">
                    <span className="text-xs font-semibold text-primary">{i + 1}. {step}</span>
                    <p className="mt-1 text-xs text-muted-foreground">{text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : loading ? (
          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 border-b px-5 py-4 last:border-0">
                <Skeleton className="h-11 w-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-2.5 w-1/2" />
                </div>
                <Skeleton className="h-7 w-24 rounded-md" />
                <Skeleton className="h-7 w-24 rounded-md" />
              </div>
            ))}
          </div>
        ) : results.length ? (
          <ProspectResults
            view={view}
            results={results}
            selected={selected}
            onToggleSelect={toggleSelect}
            enriched={enriched}
            scoreOf={scoreOf}
            icpReady={icpReady}
            pendingEnrichId={enrich.isPending ? enrich.variables?.prospectId : undefined}
            pendingScoreId={scoreLead.isPending ? scoreLead.variables?.prospectId : undefined}
            revealing={
              reveal.isPending && reveal.variables
                ? { id: reveal.variables.p.prospectId, kind: reveal.variables.kind }
                : undefined
            }
            onEnrich={handleEnrich}
            onScore={handleScore}
            onReveal={handleReveal}
            onRevealAnyway={handleRevealAnyway}
            onOpen={setDetailProspect}
          />
        ) : (
          !search.error && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-6 py-20 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <SearchIcon className="h-5 w-5" />
              </span>
              <p className="mt-1 text-lg font-semibold">No prospects found</p>
              <p className="text-sm text-muted-foreground">Try a different keyword or remove a filter token above.</p>
              {tokens.length > 0 && (
                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={clearSearch}>
                  Clear all filters
                </Button>
              )}
            </div>
          )
        )}

        {searched && search.data && total > pageSize && (
          <div className="mt-4 flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">Page {page}</p>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1 || search.isFetching}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || search.isFetching}
                aria-label="Next page"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {workbookNote ? (
          // Stays on screen, above the selection dock when there is one: the dock can be used from anywhere on the page.
          <div className={cn("pointer-events-none sticky z-20 mt-4 flex justify-center", selected.size ? "bottom-24" : "bottom-6")}>
            <div className="pointer-events-auto w-full max-w-xl rounded-xl bg-card shadow-2xl">
              <Alert variant={workbookNote.tone}>
                <p>{workbookNote.text}</p>
                <span className="mt-1 flex gap-4">
                  {workbookNote.tone !== "error" ? (
                    <Link href={`/enrichment/workbooks-v2${workbookNote.workbookId ? `/${workbookNote.workbookId}` : ""}`} className="font-medium underline underline-offset-4">
                      Open Workbooks V2
                    </Link>
                  ) : null}
                  <button type="button" className="font-medium underline underline-offset-4" onClick={() => setWorkbookNote(null)}>
                    Dismiss
                  </button>
                </span>
              </Alert>
            </div>
          </div>
        ) : null}

        <SelectionDock
          workbooks={
            canAddToWorkbook
              ? { items: workbooks.data?.data, failed: workbooks.isError, onAdd: (w) => addToWorkbook.mutate(w), pending: addToWorkbook.isPending }
              : undefined
          }
          count={selected.size}
          lists={lists.data?.data ?? []}
          onAdd={(listId) => addToList.mutate(listId)}
          onEnrich={(listId) => enrichSelected.mutate(listId)}
          onClear={() => setSelected(new Set())}
          addPending={addToList.isPending}
          enrichPending={enrichSelected.isPending}
        />
      </section>

      <AllFiltersDialog
        open={allFiltersOpen}
        onClose={() => setAllFiltersOpen(false)}
        sections={sections}
        draft={draftFilters}
        onClearAll={() => setDraftFilters(EMPTY_FILTER_DRAFT)}
        onShowResults={() => {
          setAllFiltersOpen(false);
          submitSearch();
        }}
      />

      <ProspectDetailSheet
        prospect={detailProspect}
        open={Boolean(detailProspect)}
        onClose={() => setDetailProspect(null)}
        score={detailProspect ? scores?.[detailProspect.prospectId] : undefined}
        enrichedEmail={detailProspect ? enriched[detailProspect.prospectId]?.email : undefined}
        enrichedEmailStatus={detailProspect ? enriched[detailProspect.prospectId]?.status : undefined}
      />
    </PageShell>
  );
}
