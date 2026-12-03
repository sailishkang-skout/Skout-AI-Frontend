import { useCallback, useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAuthReady } from "@/lib/api-client";
import { ANALYTICS_REPORT_KEY, useAnalyticsApi } from "@/lib/analytics";
import { useCompaniesApi } from "@/lib/crm/companies";
import { useContactsApi } from "@/lib/crm/contacts";
import { DASHBOARD_FUNNEL_KEY, DASHBOARD_SUMMARY_KEY, useDashboardApi } from "@/lib/dashboard";
import { useEnrichmentApi } from "@/lib/enrichment";
import { useSequencesApi } from "@/lib/sequences";
import { ACCOUNT_SIGNALS_QUERY_KEY, useSignalsApi } from "@/lib/signals";

/** A pointer passing over the sidebar must not fire requests; one that rests on a link does. */
const HOVER_DELAY_MS = 120;
const STALE_MS = 30_000;

type Prefetch = (client: QueryClient) => void;

/**
 * Starts a page's main queries when its sidebar link is hovered or focused. Keys and requests must
 * match the page's own useQuery calls. Free reads only: never add anything that costs credits (the
 * prospect search page runs a paid search, so it is deliberately absent).
 */
export function useNavPrefetch() {
  const queryClient = useQueryClient();
  const authReady = useAuthReady();
  const dashboard = useDashboardApi();
  const analytics = useAnalyticsApi();
  const sequences = useSequencesApi();
  const signals = useSignalsApi();
  const enrichment = useEnrichmentApi();
  const companies = useCompaniesApi();
  const contacts = useContactsApi();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const byHref: Record<string, Prefetch> = {
    "/dashboard": (c) => {
      void c.prefetchQuery({ queryKey: DASHBOARD_SUMMARY_KEY, queryFn: async () => (await dashboard.getSummary()).data, staleTime: STALE_MS });
      void c.prefetchQuery({ queryKey: DASHBOARD_FUNNEL_KEY, queryFn: async () => (await dashboard.getFunnel()).data, staleTime: STALE_MS });
    },
    "/analytics": (c) =>
      void c.prefetchQuery({ queryKey: [...ANALYTICS_REPORT_KEY, 30], queryFn: async () => (await analytics.getReport(30)).data, staleTime: STALE_MS }),
    "/sequences": (c) => {
      void c.prefetchQuery({ queryKey: ["sequences"], queryFn: () => sequences.list(), staleTime: STALE_MS });
      void c.prefetchQuery({ queryKey: ["sequences", "performance"], queryFn: () => sequences.getPerformance(), staleTime: STALE_MS });
    },
    "/signals": (c) => {
      void c.prefetchQuery({ queryKey: ACCOUNT_SIGNALS_QUERY_KEY, queryFn: () => signals.listAccounts({ limit: 100 }), staleTime: STALE_MS });
      void c.prefetchQuery({ queryKey: ["signals", "density"], queryFn: () => signals.getDensity(), staleTime: STALE_MS });
    },
    "/lists": (c) => void c.prefetchQuery({ queryKey: ["lists"], queryFn: () => enrichment.listLists(), staleTime: STALE_MS }),
    "/crm/companies": (c) => void c.prefetchQuery({ queryKey: ["crm", "companies", { search: "", page: 0 }], queryFn: () => companies.list({ limit: 25, offset: 0 }), staleTime: STALE_MS }),
    "/crm/contacts": (c) => void c.prefetchQuery({ queryKey: ["crm", "contacts", { search: "", page: 0 }], queryFn: () => contacts.list({ limit: 25, offset: 0 }), staleTime: STALE_MS }),
  };
  const byHrefRef = useRef(byHref);
  byHrefRef.current = byHref;

  const start = useCallback(
    (href: string) => {
      clearTimeout(timer.current);
      if (!authReady || !byHrefRef.current[href]) return;
      timer.current = setTimeout(() => byHrefRef.current[href]?.(queryClient), HOVER_DELAY_MS);
    },
    [authReady, queryClient]
  );
  const cancel = useCallback(() => clearTimeout(timer.current), []);
  return { start, cancel };
}
