import { useApiFetch } from "./api-client";
import type { CreditTransaction, WorkspaceCurrent } from "@/types/api";

export interface CreditPack {
  id: string;
  label: string;
  credits: number;
  amountInr: number;
}

export interface BillingInvoice {
  id: string;
  invoiceNumber: string;
  monthKey: string;
  packId: string;
  packLabel: string;
  credits: number;
  amountPaise: number;
  amountInr: number;
  currency: string;
  status: string;
  providerOrderId: string;
  razorpayPaymentId: string | null;
  paidAt: string | null;
  createdAt: string;
}

export const TRANSACTIONS_QUERY_KEY = ["credits", "transactions"] as const;

export function transactionsCsv(rows: CreditTransaction[]): string {
  const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  return [
    ["Date", "Type", "Credits", "Reference"].map(cell).join(","),
    ...rows.map((r) => [r.createdAt, r.action, r.amount, r.referenceId ?? ""].map(cell).join(",")),
  ].join("\r\n");
}

export function downloadTransactionsCsv(rows: CreditTransaction[]) {
  const url = URL.createObjectURL(new Blob([transactionsCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `skout-credits-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function useWorkspaceApi() {
  const fetchApi = useApiFetch();
  const getTransactions = (limit = 20, offset = 0, action?: string) =>
    fetchApi<{ data: CreditTransaction[]; total: number; limit: number; offset: number }>(
      `/api/v1/credits/transactions?limit=${limit}&offset=${offset}${action ? `&action=${encodeURIComponent(action)}` : ""}`
    );
  return {
    getCurrent: () =>
      fetchApi<{ data: WorkspaceCurrent }>("/api/v1/workspaces/current"),

    rename: (name: string) =>
      fetchApi<{ data: WorkspaceCurrent }>("/api/v1/workspaces/current", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      }),

    setDealPromotionThreshold: (threshold: number) =>
      fetchApi<{ data: WorkspaceCurrent }>("/api/v1/workspaces/current/deal-promotion-threshold", {
        method: "PUT",
        body: JSON.stringify({ threshold }),
      }),

    getTransactions,

    getTransactionActions: () => fetchApi<{ data: { action: string; count: number }[] }>("/api/v1/credits/actions"),

    /** Every transaction, newest first. The API gives 100 at a time. */
    getAllTransactions: async (action?: string) => {
      const rows: CreditTransaction[] = [];
      for (;;) {
        const { data, total } = await getTransactions(100, rows.length, action);
        rows.push(...data);
        if (data.length === 0 || rows.length >= total) return rows;
      }
    },

    topUpCredits: (amount = 100) =>
      fetchApi<{ data: { balance: number; amount: number } }>("/api/v1/credits/topup", {
        method: "POST",
        body: JSON.stringify({ amount }),
      }),

    getBillingConfig: () =>
      fetchApi<{ data: { razorpayEnabled: boolean; keyId: string | null; packs: CreditPack[] } }>(
        "/api/v1/billing/config"
      ),

    listInvoices: () =>
      fetchApi<{
        data: {
          invoices: BillingInvoice[];
          byMonth: { monthKey: string; invoices: BillingInvoice[]; totalInr: number }[];
        };
      }>("/api/v1/billing/invoices"),

    downloadInvoiceUrl: (id: string) => `/api/v1/billing/invoices/${id}?format=download`,

    createRazorpayOrder: (packId: string) =>
      fetchApi<{
        data: {
          orderId: string;
          amount: number;
          currency: string;
          keyId: string;
          credits: number;
          packId: string;
          packLabel: string;
        };
      }>("/api/v1/billing/razorpay/order", {
        method: "POST",
        body: JSON.stringify({ packId }),
      }),

    verifyRazorpayPayment: (result: {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    }) =>
      fetchApi<{ data: { status: string; credits: number } }>("/api/v1/billing/razorpay/verify", {
        method: "POST",
        body: JSON.stringify(result),
      }),
  };
}
