import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ApprovalsPage from "./page";

const inbox = vi.fn();
const approve = vi.fn();
const reject = vi.fn();
vi.mock("@/components/proactive/copilot-plan-card", () => ({ CopilotPlanCard: () => null }));

vi.mock("@/lib/governance", async () => {
  const actual = await vi.importActual<typeof import("@/lib/governance")>("@/lib/governance");
  return { ...actual, useGovernanceApi: () => ({ inbox, approve, reject }) };
});
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useAuthReady: () => true };
});

const REQUEST = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "enroll",
  actionKey: "copilot.enroll_list",
  policyKey: "dexter.enroll_list",
  requestedBy: { type: "agent", id: "copilot:skout" },
  reservedForMe: true,
  preview: { scope: "Enroll 40 people from Q4 into Outbound A", affectedRecordCount: 40, externalSideEffects: ["Sends emails"] },
  rationale: null,
  requiredPermission: "sequences:send",
  expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  createdAt: new Date().toISOString(),
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ApprovalsPage />
    </QueryClientProvider>
  );
}

describe("Approvals inbox", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows a waiting request with what it will do, and approves it by id", async () => {
    inbox.mockResolvedValue({ data: { requests: [REQUEST], views: [{ kind: "ai_draft", label: "AI drafts to review", count: 3, href: "/ai/review" }], total: 4 } });
    approve.mockResolvedValue({ data: { status: "executed" } });
    renderPage();
    await waitFor(() => screen.getByText("Enroll 40 people from Q4 into Outbound A"));
    expect(screen.getByText("Copilot enrolls a list into a sequence")).toBeTruthy();
    expect(screen.getByText("AI drafts to review")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Approve and run/ }));
    await waitFor(() => expect(approve).toHaveBeenCalledWith(REQUEST.id));
  });

  it("rejects by id", async () => {
    inbox.mockResolvedValue({ data: { requests: [REQUEST], views: [], total: 1 } });
    reject.mockResolvedValue({ data: { status: "rejected" } });
    renderPage();
    await waitFor(() => screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(reject).toHaveBeenCalledWith(REQUEST.id));
  });

  it("says so when nothing is waiting", async () => {
    inbox.mockResolvedValue({ data: { requests: [], views: [], total: 0 } });
    renderPage();
    await waitFor(() => screen.getByText("Nothing is waiting for you."));
  });
});
