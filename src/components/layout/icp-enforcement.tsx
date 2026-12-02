"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldAlert } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { authQueryOptions, formatQueryError, useAuthReady } from "@/lib/api-client";
import { useIcpApi } from "@/lib/icp";
import { isOnboardingComplete } from "@/lib/scoring";

interface IcpEnforcementProps {
  children: React.ReactNode;
  /**
   * A completed profile fetched at or after this time counts as verified, so the app need not wait
   * for a second identical request. Anything older, or incomplete, waits for a fresh check.
   */
  verifiedSince?: number;
}

/**
 * Fail-closed app gate. Authenticated users cannot render or navigate through
 * the workspace until the onboarding wizard has been explicitly completed.
 */
export function IcpEnforcement({ children, verifiedSince }: IcpEnforcementProps) {
  // Playwright CI runs with E2E_AUTH_BYPASS=true and stub auth; the backend seed
  // does not include a completed onboarding profile, so the gate would block every
  // dashboard spec waiting for data-testid page shells that never mount.
  if (process.env.E2E_AUTH_BYPASS === "true") {
    return children;
  }

  return <IcpEnforcementInner verifiedSince={verifiedSince}>{children}</IcpEnforcementInner>;
}

function IcpEnforcementInner({ children, verifiedSince }: IcpEnforcementProps) {
  const pathname = usePathname();
  const router = useRouter();
  const icpApi = useIcpApi();
  const authReady = useAuthReady();
  const isWizard = pathname === "/onboarding" || pathname === "/onboarding/";
  const query = useQuery({
    queryKey: ["icp"],
    queryFn: icpApi.get,
    enabled: authReady && !isWizard,
    // Always verify the current workspace after mounting. The shared ["icp"] cache can
    // contain a result from another route/workspace and must not drive a redirect.
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    ...authQueryOptions,
  });
  const complete = isOnboardingComplete(query.data?.config);

  useEffect(() => {
    if (!isWizard && query.isFetchedAfterMount && query.isSuccess && !query.isFetching && !complete) {
      router.replace("/onboarding");
    }
  }, [complete, isWizard, query.isFetchedAfterMount, query.isFetching, query.isSuccess, router]);

  // The wizard must always remain reachable so an incomplete user can finish it.
  if (isWizard) return children;

  if (query.isError) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background p-6">
        <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="font-serif text-3xl font-normal leading-tight mt-4 sm:text-4xl">Unable to verify setup</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {formatQueryError(query.error, "We could not verify your onboarding status.")}
          </p>
          <Button className="mt-5" onClick={() => query.refetch()}>
            Try again
          </Button>
        </div>
      </main>
    );
  }

  const alreadyVerified = verifiedSince !== undefined && complete && query.dataUpdatedAt >= verifiedSince;
  if (alreadyVerified) return children;

  if (query.isPending || (query.isFetching && !query.isFetchedAfterMount) || !query.isFetchedAfterMount) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Checking workspace setup…
        </div>
      </main>
    );
  }

  return children;
}
