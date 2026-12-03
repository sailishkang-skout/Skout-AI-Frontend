import { useApiFetch } from "./api-client";

/** Phase C — approvals inbox and autonomy settings. Backend: approvals.routes.ts, autonomy.routes.ts. */

export interface ApprovalRequest {
  id: string;
  kind: "send" | "enroll" | "crm_change" | "enrichment_spend" | "plan" | "workflow_step" | "content";
  actionKey: string;
  policyKey: string;
  requestedBy: { type: "user" | "agent" | "system"; id: string | null };
  reservedForMe: boolean;
  preview: {
    scope?: string;
    toolName?: string;
    assumptions?: string[];
    affectedRecordCount?: number;
    creditCost?: number;
    externalSideEffects?: string[];
    reversible?: boolean;
  };
  rationale: string | null;
  requiredPermission: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface ApprovalQueueView {
  kind: string;
  label: string;
  count: number;
  href: string;
  items?: Array<{ id: string; title: string; createdAt: string; href: string }>;
}

export interface ApprovalInbox {
  requests: ApprovalRequest[];
  views: ApprovalQueueView[];
  total: number;
}

export interface AutonomyAction {
  actionKey: string;
  mode: "off" | "ask" | "draft" | "approve" | "auto";
  level: number;
  defaultLevel: number;
  limits: { dailyCap?: number };
  source: "workspace" | "default";
}

export interface AutonomySettings {
  killSwitch: boolean;
  levels: Array<{ level: number; name: string; mode: string }>;
  actions: AutonomyAction[];
}

export function useGovernanceApi() {
  const fetchApi = useApiFetch();
  return {
    inbox: () => fetchApi<{ data: ApprovalInbox }>("/api/v1/approval-inbox"),
    approve: (id: string, reason?: string) =>
      fetchApi<{ data: { status: string; result?: unknown } }>(`/api/v1/approval-requests/${id}/approve`, {
        method: "POST",
        body: JSON.stringify(reason ? { reason } : {}),
      }),
    reject: (id: string, reason?: string) =>
      fetchApi<{ data: { status: string } }>(`/api/v1/approval-requests/${id}/reject`, {
        method: "POST",
        body: JSON.stringify(reason ? { reason } : {}),
      }),
    autonomy: () => fetchApi<{ data: AutonomySettings }>("/api/v1/autonomy"),
    setLevel: (input: { actionKey: string; level: number; dailyCap?: number | null; reason: string }) =>
      fetchApi<{ data: AutonomySettings }>("/api/v1/autonomy", { method: "PUT", body: JSON.stringify(input) }),
    setKillSwitch: (on: boolean, reason: string) =>
      fetchApi<{ data: AutonomySettings }>("/api/v1/autonomy/kill-switch", { method: "PUT", body: JSON.stringify({ on, reason }) }),
  };
}

/** Plain-language names for the governed actions. */
export const ACTION_LABELS: Record<string, string> = {
  "dexter.chat_write": "Copilot creates sequences and drafts",
  "dexter.enroll_list": "Copilot enrolls a list into a sequence",
  "dexter.plan_invoke": "Dexter runs an approved plan",
  "sequence.activate": "Activate a sequence",
  "sequence.enroll": "Automations enroll prospects",
  "activation_rule.fire": "Rules act on high-scoring prospects",
  "ai.draft_auto_approve": "AI drafts approve themselves",
  "linkedin.voice_confirm": "LinkedIn voice notes",
  "enrichment.start_run": "Copilot starts enrichment runs (spends credits)",
  "workflow.step_approval": "Workflow approval steps",
  "reply.create_task": "A meeting-request reply creates a follow-up task",
};

export const KIND_LABELS: Record<ApprovalRequest["kind"], string> = {
  send: "Send",
  enroll: "Enroll",
  crm_change: "CRM change",
  enrichment_spend: "Spends credits",
  plan: "Plan",
  workflow_step: "Workflow step",
  content: "Content",
};
