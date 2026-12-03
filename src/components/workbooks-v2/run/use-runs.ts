import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authQueryOptions, useAuthReady } from "@/lib/api-client";
import { CREDITS_QUERY_KEY } from "@/lib/enrichment";
import { isActive, mergeRuns, runsKey, useRunsApi, type RunControl, type WorkbookRun } from "@/lib/workbooks-v2-runs";
import { rowsKey } from "../use-row-window";

/** While something is running the list is read this often, as well as being written by the live feed. */
export const RUNS_POLL_MS = 3_000;
export const IDLE_RUNS_POLL_MS = 30_000;

/**
 * The workbook's runs (WB2-076). The live feed writes changes as they happen; reading the list again covers a feed that
 * dropped, a page that was away, and anything done elsewhere. Runs go on whether or not this page is open.
 */
export function useRuns(workbookId: string) {
  const api = useRunsApi();
  const client = useQueryClient();
  const authReady = useAuthReady();
  const runs = useQuery({
    ...authQueryOptions,
    queryKey: runsKey(workbookId),
    queryFn: () => api.list(workbookId),
    enabled: authReady,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? RUNS_POLL_MS : query.state.data?.some((r) => r.status === "paused") ? IDLE_RUNS_POLL_MS : false),
  });

  // A run that has ended changed cells the feed may not have delivered.
  const active = runs.data?.filter(isActive).map((r) => r.id).join(" ");
  const before = useRef("");
  useEffect(() => {
    if (active === undefined) return;
    const ended = before.current.split(" ").some((id) => id && !active.split(" ").includes(id));
    before.current = active;
    if (ended) void client.invalidateQueries({ queryKey: rowsKey(workbookId) });
  }, [active, client, workbookId]);

  // A run charges as it goes: read the balance in the top bar again whenever what the runs have used changes.
  const spent = runs.data?.reduce((total, r) => total + r.creditsUsed, 0);
  const spentBefore = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (spent === undefined) return;
    if (spentBefore.current !== undefined && spentBefore.current !== spent) void client.invalidateQueries({ queryKey: CREDITS_QUERY_KEY });
    spentBefore.current = spent;
  }, [spent, client]);

  const put = useCallback((run: WorkbookRun) => client.setQueryData<WorkbookRun[]>(runsKey(workbookId), (held) => mergeRuns(held ?? [], [run])), [client, workbookId]);
  const [failed, setFailed] = useState<{ runId: string; error: unknown } | null>(null);
  const control = useMutation({
    mutationFn: ({ runId, action }: { runId: string; action: RunControl }) => api.control(workbookId, runId, action),
    onMutate: () => setFailed(null),
    onSuccess: put,
    onError: (error, { runId }) => {
      setFailed({ runId, error });
      // The run may have moved on: show what it is now.
      void runs.refetch();
    },
  });

  return {
    runs: runs.data,
    error: runs.error,
    retry: () => void runs.refetch(),
    put,
    control: (runId: string, action: RunControl) => control.mutate({ runId, action }),
    controlling: control.isPending ? control.variables.runId : null,
    failed,
  };
}
export type Runs = ReturnType<typeof useRuns>;
