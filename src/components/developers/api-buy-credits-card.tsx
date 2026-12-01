"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { CreditPackPicker } from "@/components/billing/credit-pack-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { API_USAGE_QUERY_KEY } from "./api-usage-card";

/**
 * PAPI-084 (UI-4): buy Data Credits from Settings → Developers with the same Razorpay pack picker
 * as Settings → Workspace. API calls and the app share one wallet.
 */
export function ApiBuyCreditsCard() {
  const qc = useQueryClient();
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Coins className="h-5 w-5 text-primary" aria-hidden />
          <CardTitle>Buy credits</CardTitle>
        </div>
        <CardDescription>
          API calls use the same Data Credits as the app. When the balance runs out, calls return <code>insufficient_credits</code> until you top up.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <CreditPackPicker onPurchased={() => void qc.invalidateQueries({ queryKey: API_USAGE_QUERY_KEY })} />
      </CardContent>
    </Card>
  );
}
