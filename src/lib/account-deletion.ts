import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApiFetch, useAuthReady } from "./api-client";

export type DeletionRequestStatus = "pending_review" | "approved" | "needs_review";

export interface AccountDeletionState {
  mode: "immediate" | "owner_review";
  ownedWorkspaces: { workspaceId: string; name: string; memberCount: number }[];
  openRequest: { id: string; status: DeletionRequestStatus; executeAfter: string | null } | null;
}

export type RequestDeletionResult = { status: "completed" } | { status: "pending_review"; id: string };

export const ACCOUNT_DELETION_QUERY_KEY = ["account-deletion"] as const;

/** GET/POST /api/v1/me/account-deletion and POST .../cancel. */
export function useAccountDeletionApi() {
  const fetchApi = useApiFetch();
  return {
    get: () => fetchApi<{ data: AccountDeletionState }>("/api/v1/me/account-deletion"),
    request: (input: { confirm: "DELETE"; reason?: string }) =>
      fetchApi<{ data: RequestDeletionResult }>("/api/v1/me/account-deletion", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    cancel: () => fetchApi<unknown>("/api/v1/me/account-deletion/cancel", { method: "POST" }),
  };
}

export function useAccountDeletion() {
  const api = useAccountDeletionApi();
  const authReady = useAuthReady();
  return useQuery({
    queryKey: ACCOUNT_DELETION_QUERY_KEY,
    queryFn: async () => (await api.get()).data,
    enabled: authReady,
  });
}

export function useRequestAccountDeletion() {
  const api = useAccountDeletionApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { confirm: "DELETE"; reason?: string }) => (await api.request(input)).data,
    // After a completed deletion the user is erased; a refetch would 401 before sign-out.
    onSuccess: (data) => {
      if (data.status === "completed") return;
      return queryClient.invalidateQueries({ queryKey: ACCOUNT_DELETION_QUERY_KEY });
    },
  });
}

export function useCancelAccountDeletion() {
  const api = useAccountDeletionApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.cancel(),
    // onSettled so a 404 (request already gone) still refreshes the UI.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ACCOUNT_DELETION_QUERY_KEY }),
  });
}
