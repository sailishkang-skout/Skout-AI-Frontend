import { useApiFetch } from "./api-client";

/** Phase D — attention queue and account briefs. Backend: attention.routes.ts, account-brief.routes.ts. */

export interface AttentionItem {
  id: string;
  entityType: "contact" | "deal" | "company" | "prospect" | "sequence";
  entityId: string;
  title: string;
  reasonCode: "meeting_requested" | "reply_needs_response" | "buying_signal" | "risk_signal" | "email_bounced" | "possible_duplicate";
  detail: Record<string, unknown>;
  score: number;
  assignedToMe: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BriefClaim {
  text: string;
  sources: number[];
}

export interface AccountBrief {
  companyId: string;
  label: string;
  assertion: "inferred";
  brief: { summary: string; whatChanged: BriefClaim[]; risks: BriefClaim[]; nextSteps: BriefClaim[] } | null;
  facts: Array<{ n: number; text: string; assertion: "verified" | "inferred" | "untrusted"; source: string }>;
  model: string | null;
  generatedAt: string;
  cached: boolean;
}

export function useProactiveApi() {
  const fetchApi = useApiFetch();
  return {
    attention: () => fetchApi<{ data: AttentionItem[] }>("/api/v1/attention"),
    resolve: (id: string, action: "done" | "dismiss" | "snooze", until?: string) =>
      fetchApi<{ data: AttentionItem }>(`/api/v1/attention/${id}/${action}`, {
        method: "POST",
        body: JSON.stringify(until ? { until } : {}),
      }),
    accountBrief: (companyId: string, refresh = false) =>
      fetchApi<{ data: AccountBrief }>(`/api/v1/accounts/${companyId}/brief${refresh ? "?refresh=1" : ""}`),
  };
}

/** Where to open the record an item is about. */
export function attentionHref(item: AttentionItem): string {
  if (item.reasonCode === "possible_duplicate") return "/crm/identity-merge";
  if (item.entityType === "contact") return `/crm/360?mode=person&id=${item.entityId}`;
  if (item.entityType === "company") return `/crm/360?mode=account&id=${item.entityId}`;
  if (item.entityType === "deal") return `/crm/deals/${item.entityId}`;
  if (item.entityType === "sequence") return `/sequences/${item.entityId}`;
  return `/prospects/${encodeURIComponent(item.entityId)}`;
}

export const REASON_LABELS: Record<AttentionItem["reasonCode"], string> = {
  meeting_requested: "Meeting request",
  reply_needs_response: "Needs a reply",
  buying_signal: "Buying signal",
  risk_signal: "Risk",
  email_bounced: "Data quality",
  possible_duplicate: "Data quality",
};
