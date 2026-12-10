import { useApiFetch, useApiFetchBlob } from "./api-client";
import type { SequenceDetail } from "@/types/api";

export interface GeneratedStep {
  stepType: "email" | "linkedin" | "wait";
  delayDays: number;
  delayUnit?: "minutes" | "hours" | "days" | "weeks";
  linkedinAction?: "connect" | "message";
  subject?: string;
  bodyTemplate?: string;
}

export type ChartKind = "pie" | "bar" | "line" | "area" | "table" | "metric";

export interface ChartSpec {
  kind: ChartKind;
  title: string;
  description?: string;
  data: Array<Record<string, string | number | null>>;
  xKey?: string;
  yKeys?: string[];
  columns?: Array<{ key: string; label: string }>;
  value?: string | number;
  unit?: string;
}

export type UiActionName =
  | "open_ai_review"
  | "open_inbox"
  | "open_deliverability"
  | "open_sequences"
  | "open_lists"
  | "open_search"
  | "open_list"
  | "open_sequence"
  | "enroll_list"
  | "open_analytics"
  | "open_settings";

export type ChatAction =
  | { type: "none" }
  | { type: "email"; subject: string; html: string }
  | { type: "sequence"; name: string; steps: GeneratedStep[] }
  | { type: "analysis"; title?: string; summary?: string; charts: ChartSpec[] }
  | { type: "navigate"; path: string; label: string }
  | {
      type: "ui_action";
      name: UiActionName;
      label: string;
      params?: Record<string, string>;
      confirm?: boolean;
    };

export interface ChatExportArtifact {
  dataset: string;
  filename: string;
  rowCount: number;
  downloadUrl: string;
  /** Root-relative API path for authenticated blob download. */
  path?: string;
  exportKey: string;
  inline: boolean;
}

export interface ChatResponse {
  reply: string;
  action: ChatAction;
  applied: boolean;
  sequenceId?: string;
  draftId?: string;
  exports?: ChatExportArtifact[];
  toolPreview?: ToolActionPreview | null;
  /** §8.13 SP-13 — set when this turn called the read-only explain_score tool; the backend
   * captures its structured result so the UI can render a real breakdown card instead of only
   * the model's prose summary of it. */
  scoreBreakdown?: ScoreBreakdown;
  mode?: ChatMode;
  /** True when Ask mode queued the email into AI Review. */
  segregated?: boolean;
}

/** Mirrors explain_score's tool-response shape verbatim (backend ai-workspace-tools.service.ts). */
export interface ScoreBreakdown {
  prospectId: string;
  icp: {
    score: number;
    band: string;
    version: string | null;
    source: "llm" | "heuristic";
    dimensions: Record<string, { score: number; matched: boolean; explanation: string; counted?: boolean }>;
    reasoning: string;
  };
  signalStack: {
    score: number;
    band: string;
    distinctSignalTypes: number;
    reachableDecisionMaker: boolean;
    contributingSignals: Array<{
      id: string;
      signalType: string;
      confidence: number;
      detectedAt: string;
      weight: number;
    }>;
    weights: Record<string, unknown>;
  };
}

export interface ToolActionPreview {
  toolName: string;
  scope: string;
  assumptions: string[];
  affectedRecordCount: number;
  creditCost: number;
  externalSideEffects: string[];
  args: Record<string, unknown>;
  /** Server-issued id; the only thing Confirm sends. Absent when the preview cannot be confirmed. */
  previewId?: string;
}

export type ChatMode = "auto" | "ask";
/** "cro" = R19.2 admin-only exec rollup agent — a different axis from CopilotPersona below (see
 * ai-copilot-personas.service.ts's doc comment): `agent` governs real security/behavioral
 * differences, `persona` only adds a role-specific framing (and, for some personas, a narrower
 * tool subset) on top of whichever agent is active. */
export type ChatAgent = "skout" | "dexter" | "cro";

/** §8.13 SP-14 — mirrors COPILOT_PERSONAS verbatim (backend ai-copilot-personas.service.ts). */
export const COPILOT_PERSONAS = ["sales", "crm_data", "meeting_call", "gtm_strategy"] as const;
export type CopilotPersona = (typeof COPILOT_PERSONAS)[number];

export interface CopilotPersonaOption {
  id: CopilotPersona;
  label: string;
  description: string;
}

/** Labels/descriptions duplicated from the backend registry (not itself importable into a
 * browser bundle) — kept in sync manually; the backend is the source of truth for behavior. */
export const COPILOT_PERSONA_OPTIONS: CopilotPersonaOption[] = [
  { id: "sales", label: "Sales", description: "Finds accounts, builds lists, drafts outreach, and launches sequences." },
  {
    id: "crm_data",
    label: "CRM Data",
    description: "Looks up and explains prospect, thread, and list data — read-only, no outreach actions.",
  },
  { id: "meeting_call", label: "Meeting/Call", description: "Meeting and call follow-up assistant." },
  { id: "gtm_strategy", label: "GTM Strategy", description: "GTM planning and performance-summary assistant." },
];

export interface ChatContext {
  subject?: string;
  body?: string;
  kind?: "email" | "sequence" | "general";
  /** Current dashboard path — helps the model pick product guides. */
  page?: string;
  prospectId?: string;
  threadId?: string;
  listId?: string;
  sequenceId?: string;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function useAiChatApi() {
  const fetchApi = useApiFetch();
  const fetchBlob = useApiFetchBlob();

  return {
    chat: (
      input: {
        messages: { role: "user" | "assistant"; content: string }[];
        mode: ChatMode;
        stageForReview?: boolean;
        agent?: ChatAgent;
        persona?: CopilotPersona;
        context?: ChatContext;
      },
      /** Lets callers cap how long they'll wait — without it, a stalled connection leaves the
       * chat UI stuck on "thinking…" forever with no error and no way to recover but a reload. */
      signal?: AbortSignal
    ) =>
      fetchApi<ChatResponse>("/api/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify(input),
        signal,
      }),

    /** Confirms a previewed action. The server runs the arguments it stored with the preview. */
    executeTool: (previewId: string) =>
      fetchApi<{ result: Record<string, unknown>; sequenceId?: string; applied: boolean }>(
        "/api/v1/ai/execute-tool",
        {
          method: "POST",
          body: JSON.stringify({ previewId }),
        }
      ),

    createFromSteps: (input: { name: string; steps: GeneratedStep[] }) =>
      fetchApi<SequenceDetail>("/api/v1/sequences/from-steps", {
        method: "POST",
        body: JSON.stringify(input),
      }),

    /** R15.2 — log a confirmed AI-executed write action to the audit trail. Fire-and-forget:
     * failures here must never block the action itself, which has already succeeded by the
     * time this is called. Kept for any future guarded action that isn't atomic server-side;
     * enroll_list itself now goes through `enrollList` below instead. */
    logAudit: (input: { agent: ChatAgent; action: string; entityType: string; entityId: string; details?: Record<string, unknown> }) =>
      fetchApi<{ data: { logged: boolean } }>("/api/v1/ai/audit", {
        method: "POST",
        body: JSON.stringify(input),
      }),

    /** R15.2 — DexterAI's one guarded write action. Enroll + audit log happen server-side in a
     * single request, so a client that dies mid-flow can't enroll a list without it being
     * recorded (the previous enroll-then-separately-call-/ai/audit pattern could). */
    enrollList: (input: { listId: string; sequenceId: string }) =>
      fetchApi<{ data: { enrolled: number; skipped: number; total: number } }>("/api/v1/ai/actions/enroll-list", {
        method: "POST",
        body: JSON.stringify(input),
      }),

    /** Authenticated download of a CSV the assistant generated via export_dataset. */
    downloadExport: async (artifact: ChatExportArtifact) => {
      const path =
        artifact.path ??
        `/api/v1/ai/exports/download?key=${encodeURIComponent(artifact.exportKey)}`;
      const blob = await fetchBlob(path);
      triggerBlobDownload(blob, artifact.filename);
    },
  };
}
