import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AiOperationsPage from "./page";

const ops = vi.fn();
const dataProcessing = vi.fn();
vi.mock("@/lib/advanced", async () => {
  const actual = await vi.importActual<typeof import("@/lib/advanced")>("@/lib/advanced");
  return { ...actual, useAiOpsApi: () => ({ ops, dataProcessing }) };
});
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useAuthReady: () => true };
});

const REPORT = {
  since: new Date().toISOString(),
  approvals: { byStatus: [{ status: "pending", kind: "enroll", count: 3 }], decisionSeconds: { p50: 600, p90: 3600 } },
  policy: [{ actionKey: "sequence.enroll", outcome: "denied", heldBy: "kill_switch", count: 4 }],
  llm: { byPurposeModel: [{ purpose: "reply_tag", model: "m", calls: 10, errors: 1, tokens: 1200, costUsd: 0.012, p50LatencyMs: 420 }], totalCostUsd: 0.012, totalCalls: 10, errorRate: 0.1 },
  eventSpine: { waiting: 0, deadLettered: 2, oldestWaitingSeconds: null },
  attention: { openByReason: [], done: 3, dismissed: 1, acceptanceRate: 0.75 },
  automations: { runsByStatus: [], outcomeUnknownSteps: 0 },
  replyTagging: { accepted: 9, overridden: 1, acceptanceRate: 0.9 },
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AiOperationsPage />
    </QueryClientProvider>
  );
}

describe("AI operations", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows spend, approvals waiting, acceptance, what the limits held and outbox problems", async () => {
    ops.mockResolvedValue({ data: REPORT });
    dataProcessing.mockResolvedValue({
      data: {
        provider: { name: "OpenRouter", role: "x", routesTo: "y" },
        promptStorage: "No prompts stored.",
        untrustedContent: "Fenced.",
        redaction: "Redacted.",
        retentionDays: {},
        features: [{ purpose: "reply_tag", feature: "Reply tagging", model: "m", dataSent: ["the reply's text"], emailsAndPhonesRedacted: true }],
      },
    });
    renderPage();
    await waitFor(() => screen.getByText("$0.01"));
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("75%")).toBeTruthy();
    expect(screen.getByText("kill switch")).toBeTruthy();
    expect(screen.getByText(/2 events failed to publish/)).toBeTruthy();
    await waitFor(() => screen.getByText("Reply tagging"));
    expect(screen.getByText("contact details removed")).toBeTruthy();
  });
});
