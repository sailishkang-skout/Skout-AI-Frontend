import { useApiFetch } from "./api-client";

/** Phase E — deal risk (N9), workflow drafts (N7), Copilot plans (N6). */

export interface DealRisk {
  dealId: string;
  dealName: string;
  score: number;
  level: "low" | "medium" | "high";
  drivers: Array<{ code: string; weight: number; text: string; sources: string[] }>;
  assessedAt: string;
}

export interface WorkflowDraft {
  automationId: string;
  name: string;
  description: string;
  openQuestions: string[];
  toCompleteBeforePublish: Array<{ path: string; message: string }>;
}

export interface CopilotPlan {
  planId: string;
  objective: string;
  summary: string;
  steps: Array<{ index: number; tool: string; why: string; status: "awaiting_approval" | "not_prepared"; approvalId?: string; error?: string }>;
  openQuestions: string[];
}

export function useAdvancedApi() {
  const fetchApi = useApiFetch();
  return {
    dealRisk: (dealId: string) => fetchApi<{ data: DealRisk }>(`/api/v1/deals/${dealId}/risk`),
    draftWorkflow: (text: string) =>
      fetchApi<{ data: WorkflowDraft }>("/api/v1/automations/draft-from-text", { method: "POST", body: JSON.stringify({ text }) }),
    plan: (objective: string) => fetchApi<{ data: CopilotPlan }>("/api/v1/ai/plans", { method: "POST", body: JSON.stringify({ objective }) }),
  };
}

/** Phase F — AI operations (review §12.3) and data-processing disclosure (§10.3). */
export interface AiOpsReport {
  since: string;
  approvals: { byStatus: Array<{ status: string; kind: string; count: number }>; decisionSeconds: { p50: number | null; p90: number | null } };
  policy: Array<{ actionKey: string; outcome: string; heldBy: string | null; count: number }>;
  llm: {
    byFeature: AiFeatureUsage[];
    totalCostUsd: number;
    totalCalls: number;
    errorRate: number | null;
  };
  eventSpine: { waiting: number; deadLettered: number; oldestWaitingSeconds: number | null };
  attention: { openByReason: Array<{ reasonCode: string; count: number }>; done: number; dismissed: number; acceptanceRate: number | null };
  automations: { runsByStatus: Array<{ status: string; count: number }>; outcomeUnknownSteps: number };
  replyTagging: { accepted: number; overridden: number; acceptanceRate: number | null };
}

export interface AiFeatureUsage {
  purpose: string;
  /** Customer-facing name; absent from reports served before the API grouped cost by feature. */
  feature?: string;
  calls: number;
  errors: number;
  tokens: number;
  costUsd: number;
  p50LatencyMs: number;
}

export interface AiDataProcessing {
  /** Plain promises about AI data handling, vendor- and implementation-neutral. */
  commitments: string[];
  retentionDays: Record<string, number>;
  features: Array<{ purpose: string; feature: string; area?: string; dataSent: string[]; emailsAndPhonesRedacted: boolean }>;
  /** Features that look like AI but are computed inside Skout, so nothing leaves it. */
  computedInSkout?: Array<{ feature: string; area: string; basis: string }>;
}

export function useAiOpsApi() {
  const fetchApi = useApiFetch();
  return {
    ops: (days: number) => fetchApi<{ data: AiOpsReport }>(`/api/v1/ai/ops?days=${days}`),
    dataProcessing: () => fetchApi<{ data: AiDataProcessing }>("/api/v1/ai/data-processing"),
  };
}
