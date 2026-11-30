"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { useAuthReady } from "@/lib/api-client";
import { openRazorpayCheckout, useBillingApi } from "@/lib/billing";
import { refreshCredits } from "@/lib/enrichment";

export const BILLING_CONFIG_KEY = ["billing", "config"] as const;

/**
 * Credit pack picker with Razorpay checkout. Used by Settings → Workspace and Settings → Developers
 * (PAPI-084, UI-4). After a payment it verifies it, refreshes every credit balance and calls
 * `onPurchased`; if verification fails client-side the Razorpay webhook still adds the credits.
 */
export function CreditPackPicker({ onPurchased }: { onPurchased?: (credits: number) => void }) {
  const billing = useBillingApi();
  const queryClient = useQueryClient();
  const authReady = useAuthReady();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [packId, setPackId] = useState<string | null>(null);

  const config = useQuery({
    queryKey: BILLING_CONFIG_KEY,
    queryFn: async () => (await billing.getConfig()).data,
    enabled: authReady,
  });

  const buy = useMutation({
    mutationFn: async (id: string) => {
      setError(null);
      setMessage(null);
      setPackId(id);
      const res = await billing.createOrder(id);
      await openRazorpayCheckout(res.data, {
        onSuccess: (result) => {
          void (async () => {
            try {
              await billing.verifyPayment(result);
              setMessage(`Payment confirmed — ${res.data.credits.toLocaleString()} credits added.`);
            } catch {
              // The webhook is the backstop, so the credits may still arrive shortly.
              setMessage(`Payment received — ${res.data.credits.toLocaleString()} credits will appear shortly.`);
            } finally {
              refreshCredits(queryClient);
              onPurchased?.(res.data.credits);
            }
          })();
        },
      });
    },
    onError: () => setError("Couldn't start checkout. Razorpay may not be fully configured yet — please try again or contact support."),
    onSettled: () => setPackId(null),
  });

  const packs = config.data?.packs ?? [];

  return (
    <div className="space-y-3">
      {message ? <Alert variant="success">{message}</Alert> : null}
      {error ? (
        <Alert variant="error" dismissible>
          {error}
        </Alert>
      ) : null}
      {config.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading credit packs…</p>
      ) : packs.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {packs.map((pack) => (
            <button
              key={pack.id}
              type="button"
              disabled={buy.isPending}
              onClick={() => buy.mutate(pack.id)}
              aria-label={`Buy ${pack.label}: ${pack.credits.toLocaleString()} credits for ₹${pack.amountInr.toLocaleString("en-IN")}`}
              className="flex flex-col rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary/50 hover:bg-muted/30 disabled:opacity-60"
            >
              <span className="font-semibold">{pack.label}</span>
              <span className="mt-1 text-2xl font-bold tabular-nums">{pack.credits.toLocaleString()}</span>
              <span className="text-xs text-muted-foreground">credits</span>
              <span className="mt-3 text-sm font-medium">₹{pack.amountInr.toLocaleString("en-IN")}</span>
              {packId === pack.id && buy.isPending ? (
                <span className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Opening checkout…
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Credit packs are unavailable right now. Please try again shortly.</p>
      )}
      <p className="text-xs text-muted-foreground">Secure payments powered by Razorpay. Credits are added automatically once payment is confirmed.</p>
    </div>
  );
}
