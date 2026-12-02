"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Command, defaultFilter } from "cmdk";
import { Building2, Clock, DollarSign, FileText, Loader2, Search, User, UserRound, UserRoundSearch } from "lucide-react";
import { allNavGroups, filterNavGroups, type NavItem } from "@/components/workspace/nav-config";
import { useNavAccess } from "@/components/workspace/use-nav-access";
import { useAuthReady } from "@/lib/api-client";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/command-palette-events";
import { useCompaniesApi } from "@/lib/crm/companies";
import { useContactsApi } from "@/lib/crm/contacts";
import { useDealsApi } from "@/lib/crm/deals";
import { useEnrichmentApi } from "@/lib/enrichment";
import { featureForAppPath, isFeatureOn } from "@/lib/feature-nav";
import { hasNavPermission } from "@/lib/nav-permissions";
import type { ProspectSummary, SearchProspectsResponse } from "@/types/api";
import { readRecentItems, rememberRecentItem, type RecentItem, type RecentKind } from "@/lib/recent-items";

// Loaded on first use: the palette sits in every page's shell, the sheet is rarely opened.
const ProspectDetailSheet = dynamic(
  () => import("@/components/prospects/prospect-detail-sheet").then((m) => m.ProspectDetailSheet),
  { ssr: false }
);

/** Most people kept from search results seen this visit (memory only, gone on reload). */
const SEEN_LIMIT = 500;
const SEARCH_ALL_VALUE = "search-all-prospects";

/**
 * "Search all prospects" costs credits, so it always ranks last: Enter must never land on it while
 * any free result matches.
 */
function rankItems(value: string, search: string, keywords?: string[]): number {
  return value.startsWith(SEARCH_ALL_VALUE) ? 0.000001 : defaultFilter(value, search, keywords);
}

const SEARCH_RESULT_LIMIT = 5;
const MIN_SEARCH_LENGTH = 2;
const DEBOUNCE_MS = 300;

const ITEM_CLASS =
  "relative flex cursor-pointer select-none items-center rounded-sm px-2 py-2 text-sm text-foreground outline-none aria-selected:bg-accent aria-selected:text-accent-foreground";
const GROUP_CLASS = "px-2 py-1.5 text-xs font-medium text-muted-foreground";

const RECENT_ICONS: Record<RecentKind, React.ComponentType<{ className?: string }>> = {
  page: Clock,
  company: Building2,
  contact: User,
  deal: DollarSign,
  prospect: UserRound,
};

/**
 * Page links in a group, with submenus flattened to their child pages. A child keeps its parent's
 * name ("Enrichment · Overview") so several "Overview" pages stay distinguishable.
 */
function leaves(items: NavItem[], parent?: string, parentIcon: NavItem["icon"] = FileText): NavItem[] {
  return items.flatMap((item) => {
    // "Lists · Lists" says nothing more than "Lists".
    const label = parent && parent !== item.label ? `${parent} · ${item.label}` : item.label;
    const icon = item.icon ?? parentIcon;
    return item.children?.length ? leaves(item.children, label, icon) : [{ ...item, label, icon }];
  });
}

interface SavedProspect {
  prospectId: string;
  name: string;
  title: string;
  company: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [prospect, setProspect] = useState<ProspectSummary | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const authReady = useAuthReady();
  const companiesApi = useCompaniesApi();
  const contactsApi = useContactsApi();
  const dealsApi = useDealsApi();
  const enrichmentApi = useEnrichmentApi();
  const queryClient = useQueryClient();
  const [seen, setSeen] = useState<ReadonlyMap<string, ProspectSummary>>(new Map());

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const show = () => setOpen(true);
    document.addEventListener("keydown", down);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, show);
    return () => {
      document.removeEventListener("keydown", down);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, show);
    };
  }, []);

  // Every way of closing (Escape, clicking outside, picking a result) starts the next search fresh,
  // and every opening shows the latest recents.
  useEffect(() => {
    if (open) setRecent(readRecentItems());
    else setQuery("");
  }, [open]);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(query), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query]);

  // Same filtering as the sidebar, so the palette never offers a page the user would be turned away from.
  const access = useNavAccess();
  const { granted, features } = access;
  const pageGroups = useMemo(() => filterNavGroups(allNavGroups, access), [access]);
  const allowedHrefs = useMemo(
    () => new Set(pageGroups.flatMap((group) => leaves(group.items)).map((item) => item.href)),
    [pageGroups]
  );

  // People already returned by Search & Discover this visit can be found again for free. This only
  // reads results that were already paid for; it never searches.
  useEffect(() => {
    const collect = (results: ProspectSummary[]) =>
      setSeen((prev) => {
        const fresh = results.filter((r) => r.fullName && !prev.has(r.prospectId));
        if (fresh.length === 0) return prev;
        return new Map([...fresh.map((r) => [r.prospectId, r] as const), ...Array.from(prev)].slice(0, SEEN_LIMIT));
      });
    for (const [, data] of queryClient.getQueriesData<SearchProspectsResponse>({ queryKey: ["prospects", "search"] })) {
      collect(data?.results ?? []);
    }
    return queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      const [scope, kind] = event.query.queryKey;
      if (scope !== "prospects" || kind !== "search") return;
      collect((event.query.state.data as SearchProspectsResponse | undefined)?.results ?? []);
    });
  }, [queryClient]);

  // Remember pages the user opens (by any route: sidebar, links, the palette itself).
  useEffect(() => {
    const page = leaves(allNavGroups.flatMap((group) => group.items)).find((item) => item.href === pathname);
    if (page) rememberRecentItem({ kind: "page", href: page.href, label: page.label });
  }, [pathname]);

  const crmOn = isFeatureOn(features, "crm");
  const prospectsFeature = featureForAppPath("/prospects/search");
  const prospectsOn =
    hasNavPermission("enrichment:read", granted) && (!prospectsFeature || isFeatureOn(features, prospectsFeature));

  const searchTerm = debouncedQuery.trim();
  const searchEnabled = open && authReady && crmOn && searchTerm.length >= MIN_SEARCH_LENGTH;

  const companiesQuery = useQuery({
    queryKey: ["command-palette", "companies", searchTerm],
    queryFn: () => companiesApi.list({ search: searchTerm, limit: SEARCH_RESULT_LIMIT }),
    enabled: searchEnabled,
  });
  const contactsQuery = useQuery({
    queryKey: ["command-palette", "contacts", searchTerm],
    queryFn: () => contactsApi.list({ search: searchTerm, limit: SEARCH_RESULT_LIMIT }),
    enabled: searchEnabled,
  });
  const dealsQuery = useQuery({
    queryKey: ["command-palette", "deals", searchTerm],
    queryFn: () => dealsApi.list({ search: searchTerm, limit: SEARCH_RESULT_LIMIT }),
    enabled: searchEnabled,
  });

  // Saved prospects are searched in the browser: prospect *discovery* search costs credits per
  // call, so the palette must never run it on a keystroke. Loaded once per minute at most.
  const savedProspectsQuery = useQuery({
    queryKey: ["command-palette", "saved-prospects"],
    queryFn: enrichmentApi.listActivations,
    enabled: open && authReady && prospectsOn,
    staleTime: 60_000,
  });
  const prospectMatches = useMemo<SavedProspect[]>(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (query.trim().length < MIN_SEARCH_LENGTH || !savedProspectsQuery.data) return [];
    const out: SavedProspect[] = [];
    for (const record of savedProspectsQuery.data.data) {
      const s = record.snapshot ?? {};
      const p = { prospectId: record.prospectId, name: text(s.fullName), title: text(s.title), company: text(s.companyName) };
      if (!p.name) continue;
      const haystack = `${p.name} ${p.title} ${p.company}`.toLowerCase();
      if (words.every((w) => haystack.includes(w))) out.push(p);
      if (out.length >= SEARCH_RESULT_LIMIT) break;
    }
    return out;
  }, [query, savedProspectsQuery.data]);

  const discoverOn = allowedHrefs.has("/prospects/search");
  const seenMatches = useMemo<ProspectSummary[]>(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (query.trim().length < MIN_SEARCH_LENGTH || !discoverOn) return [];
    const saved = new Set(prospectMatches.map((p) => p.prospectId));
    const out: ProspectSummary[] = [];
    for (const p of Array.from(seen.values())) {
      if (saved.has(p.prospectId)) continue;
      const haystack = `${p.fullName} ${p.title} ${p.companyName ?? ""}`.toLowerCase();
      if (words.every((w) => haystack.includes(w))) out.push(p);
      if (out.length >= SEARCH_RESULT_LIMIT) break;
    }
    return out;
  }, [query, seen, prospectMatches, discoverOn]);

  const isSearching =
    (searchEnabled && (companiesQuery.isFetching || contactsQuery.isFetching || dealsQuery.isFetching)) ||
    (query.trim().length >= MIN_SEARCH_LENGTH && savedProspectsQuery.isFetching);

  const go = (item: RecentItem) => {
    setRecent(rememberRecentItem(item));
    setOpen(false);
    if (item.kind === "prospect" && item.prospectId) {
      // Opened in place: visiting the search page runs its default search, which costs a credit.
      // The sheet loads the full record itself, and that lookup is free.
      setProspect({
        prospectId: item.prospectId,
        companyId: "",
        fullName: item.label,
        title: "",
        seniority: "",
        country: "",
        industry: "",
        companyDomain: "",
        companyName: item.detail,
      });
      return;
    }
    router.push(item.href);
  };

  // A remembered record or page the user has since lost access to is not offered again.
  // The page already on screen is skipped too: jumping to it does nothing.
  const visibleRecent = recent.filter((item) => {
    if (item.href === pathname) return false;
    if (item.kind === "page") return allowedHrefs.has(item.href);
    if (item.kind === "prospect") return prospectsOn;
    return crmOn;
  });
  // Held back until the free lookups settle, so a quick Enter cannot land on it.
  const showSearchAll =
    discoverOn && !isSearching && query === debouncedQuery && query.trim().length >= MIN_SEARCH_LENGTH;
  const searchAll = () => {
    const q = query.trim();
    setOpen(false);
    router.push(`/prospects/search?q=${encodeURIComponent(q)}`);
  };
  const showRecent = query.trim() === "" && visibleRecent.length > 0;

  if (!open) {
    return prospect ? <ProspectDetailSheet prospect={prospect} open onClose={() => setProspect(null)} /> : null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[20vh] sm:pt-[25vh]">
      <div
        className="fixed inset-0 bg-black/45 transition-opacity"
        onClick={() => setOpen(false)}
      />
      <Command
        className="relative z-50 flex h-full w-full max-w-[640px] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl sm:h-auto"
        label="Global Command Menu"
        filter={rankItems}
      >
        <div className="flex items-center border-b px-3" cmdk-input-wrapper="">
          <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
          <Command.Input
            autoFocus
            value={query}
            onValueChange={setQuery}
            className="flex h-12 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
            placeholder={
              prospectsOn
                ? "Search companies, contacts, deals, saved prospects, or jump to a page..."
                : "Search companies, contacts, deals, or jump to a page..."
            }
          />
          {isSearching && <Loader2 className="h-4 w-4 shrink-0 animate-spin opacity-50" />}
        </div>
        <Command.List className="max-h-[50vh] overflow-y-auto overflow-x-hidden p-2 pb-4">
          <Command.Empty className="py-6 text-center text-sm">No results found.</Command.Empty>

          {showRecent && (
            <Command.Group heading="Recent" className={GROUP_CLASS}>
              {visibleRecent.map((item) => {
                const Icon = RECENT_ICONS[item.kind];
                return (
                  <Command.Item key={`recent:${item.href}`} value={`recent ${item.href} ${item.label}`} onSelect={() => go(item)} className={ITEM_CLASS}>
                    <Icon className="mr-2 h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {item.detail && <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{item.detail}</span>}
                  </Command.Item>
                );
              })}
            </Command.Group>
          )}

          {searchEnabled && (companiesQuery.data?.data.length ?? 0) > 0 && (
            <Command.Group heading="Companies" className={GROUP_CLASS}>
              {companiesQuery.data!.data.map((company) => (
                <Command.Item
                  key={company.id}
                  value={`company-${company.id}-${company.name}`}
                  onSelect={() =>
                    go({ kind: "company", href: `/crm/companies/${company.id}`, label: company.name, detail: company.domain ?? undefined })
                  }
                  className={ITEM_CLASS}
                >
                  <Building2 className="mr-2 h-4 w-4 shrink-0" />
                  <span className="truncate">{company.name}</span>
                  {company.domain && (
                    <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{company.domain}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {searchEnabled && (contactsQuery.data?.data.length ?? 0) > 0 && (
            <Command.Group heading="Contacts" className={GROUP_CLASS}>
              {contactsQuery.data!.data.map((contact) => {
                const name = `${contact.firstName} ${contact.lastName ?? ""}`.trim();
                return (
                  <Command.Item
                    key={contact.id}
                    value={`contact-${contact.id}-${contact.firstName}-${contact.lastName ?? ""}`}
                    onSelect={() =>
                      go({ kind: "contact", href: `/crm/contacts/${contact.id}`, label: name, detail: contact.email ?? undefined })
                    }
                    className={ITEM_CLASS}
                  >
                    <User className="mr-2 h-4 w-4 shrink-0" />
                    <span className="truncate">{name}</span>
                    {contact.email && (
                      <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">{contact.email}</span>
                    )}
                  </Command.Item>
                );
              })}
            </Command.Group>
          )}

          {searchEnabled && (dealsQuery.data?.data.length ?? 0) > 0 && (
            <Command.Group heading="Deals" className={GROUP_CLASS}>
              {dealsQuery.data!.data.map((deal) => (
                <Command.Item
                  key={deal.id}
                  value={`deal-${deal.id}-${deal.name}`}
                  onSelect={() => go({ kind: "deal", href: `/crm/deals/${deal.id}`, label: deal.name })}
                  className={ITEM_CLASS}
                >
                  <DollarSign className="mr-2 h-4 w-4 shrink-0" />
                  <span className="truncate">{deal.name}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {prospectMatches.length > 0 && (
            <Command.Group heading="Saved prospects" className={GROUP_CLASS}>
              {prospectMatches.map((p) => {
                const detail = [p.title, p.company].filter(Boolean).join(" · ");
                return (
                  <Command.Item
                    key={p.prospectId}
                    value={`prospect-${p.prospectId} ${p.name} ${p.title} ${p.company}`}
                    onSelect={() =>
                      go({
                        kind: "prospect",
                        href: `prospect:${p.prospectId}`,
                        prospectId: p.prospectId,
                        label: p.name,
                        detail: p.company || undefined,
                      })
                    }
                    className={ITEM_CLASS}
                  >
                    <UserRound className="mr-2 h-4 w-4 shrink-0" />
                    <span className="truncate">{p.name}</span>
                    {detail && <span className="ml-auto max-w-[55%] shrink-0 truncate pl-2 text-xs text-muted-foreground">{detail}</span>}
                  </Command.Item>
                );
              })}
            </Command.Group>
          )}

          {seenMatches.length > 0 && (
            <Command.Group heading="From your recent searches" className={GROUP_CLASS}>
              {seenMatches.map((p) => {
                const detail = [p.title, p.companyName].filter(Boolean).join(" · ");
                return (
                  <Command.Item
                    key={p.prospectId}
                    value={`seen-${p.prospectId} ${p.fullName} ${p.title} ${p.companyName ?? ""}`}
                    onSelect={() =>
                      go({
                        kind: "prospect",
                        href: `prospect:${p.prospectId}`,
                        prospectId: p.prospectId,
                        label: p.fullName,
                        detail: p.companyName || undefined,
                      })
                    }
                    className={ITEM_CLASS}
                  >
                    <UserRound className="mr-2 h-4 w-4 shrink-0" />
                    <span className="truncate">{p.fullName}</span>
                    {detail && <span className="ml-auto max-w-[55%] shrink-0 truncate pl-2 text-xs text-muted-foreground">{detail}</span>}
                  </Command.Item>
                );
              })}
            </Command.Group>
          )}

          {pageGroups.map((group) => (
            <Command.Group key={group.label} heading={group.label} className={GROUP_CLASS}>
              {leaves(group.items).map((item) => (
                <Command.Item
                  key={item.href}
                  value={`page ${item.href} ${item.label}`}
                  onSelect={() => go({ kind: "page", href: item.href, label: item.label })}
                  className={ITEM_CLASS}
                >
                  {item.icon && <item.icon className="mr-2 h-4 w-4" />}
                  {item.label}
                </Command.Item>
              ))}
            </Command.Group>
          ))}

          {showSearchAll && (
            <Command.Group heading="All prospects" className={GROUP_CLASS}>
              <Command.Item value={SEARCH_ALL_VALUE} onSelect={searchAll} className={ITEM_CLASS}>
                <UserRoundSearch className="mr-2 h-4 w-4 shrink-0" />
                <span className="truncate">Search all prospects for “{query.trim()}”</span>
                <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">Uses credits</span>
              </Command.Item>
            </Command.Group>
          )}
        </Command.List>
      </Command>
    </div>
  );
}
