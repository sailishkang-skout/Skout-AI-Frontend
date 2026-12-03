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
