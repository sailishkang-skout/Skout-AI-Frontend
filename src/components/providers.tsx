"use client";

import { ConfirmProvider } from "@/components/ui/confirm";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError, isRetryableAuthError } from "@/lib/api-client";
import { createClientLogger, logAndCapture } from "@/lib/logger";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { CreditsModalProvider } from "@/components/credits/insufficient-credits-modal";
import { PostHogProvider } from "@/components/posthog-provider";
import { ExtensionAuthSync } from "@/components/extension-auth-sync";
import { StubExtensionAuthSync } from "@/components/stub-extension-auth-sync";
import { AuthProvider, resolvedAuthMode } from "@/lib/auth";

const log = createClientLogger("react-query");

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (error, query) => {
            // ApiError is already logged in api-client; only capture unexpected failures.
            if (error instanceof ApiError || isRetryableAuthError(error)) return;
            logAndCapture(log, error, "query failed", { queryKey: query.queryKey });
          },
        }),
        mutationCache: new MutationCache({
          onError: (error, _variables, _context, mutation) => {
            if (error instanceof ApiError || isRetryableAuthError(error)) return;
            logAndCapture(log, error, "mutation failed", {
              mutationKey: mutation.options.mutationKey,
            });
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            refetchOnWindowFocus: false,
            retry: (failureCount, error) =>
              isRetryableAuthError(error) ? failureCount < 3 : failureCount < 1,
            retryDelay: (attempt) => Math.min(1000, 100 * 2 ** attempt),
          },
        },
      })
  );

  // Marks the page as interactive once React has hydrated it. Browser tests wait for this before
  // typing or clicking: input on the server-rendered page before then is silently lost.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "true";
  }, []);

  return (
    <ThemeProvider>
      <PostHogProvider>
        <AuthProvider>
          {resolvedAuthMode === "custom" ? <ExtensionAuthSync /> : <StubExtensionAuthSync />}
          <CreditsModalProvider>
            <QueryClientProvider client={queryClient}>
              <ConfirmProvider>{children}</ConfirmProvider>
            </QueryClientProvider>
          </CreditsModalProvider>
        </AuthProvider>
      </PostHogProvider>
    </ThemeProvider>
  );
}