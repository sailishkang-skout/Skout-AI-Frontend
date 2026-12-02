import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ACCESS_QUERY_KEY, type AccessState } from "@/lib/access";
import { useApiFetch, useAuthReady } from "@/lib/api-client";
import type { NavAccess } from "./nav-config";

interface MeData {
  role?: string;
  permissions?: string[];
}

/** What the signed-in user may open, for the sidebar, section tabs and search alike. */
export function useNavAccess(): NavAccess {
  const apiFetch = useApiFetch();
  const authReady = useAuthReady();
  const { data: me } = useQuery<MeData>({
    queryKey: ["me"],
    queryFn: () => apiFetch("/api/v1/me"),
    enabled: authReady,
    staleTime: 30_000,
  });
  // Read-only: AccessGate loads the switches; until it has, nothing is hidden (the API still enforces).
  const { data: access } = useQuery<AccessState>({ queryKey: ACCESS_QUERY_KEY, enabled: false });
  return useMemo(
    () => ({ granted: me?.permissions ?? [], features: access?.features, role: me?.role }),
    [me?.permissions, me?.role, access?.features]
  );
}
