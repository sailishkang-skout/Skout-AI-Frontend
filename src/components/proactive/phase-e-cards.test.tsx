import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DealRiskCard } from "./deal-risk-card";
import { CopilotPlanCard } from "./copilot-plan-card";

const dealRisk = vi.fn();
const plan = vi.fn();
vi.mock("@/lib/advanced", async () => {
  const actual = await vi.importActual<typeof import("@/lib/advanced")>("@/lib/advanced");
  return { ...actual, useAdvancedApi: () => ({ dealRisk, plan }) };
});
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useAuthReady: () => true };
});

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

describe("DealRiskCard (N9)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the level and every driver with its weight", async () => {
    dealRisk.mockResolvedValue({
      data: {
        dealId: "d",
        dealName: "Acme",
        score: 75,
        level: "high",
        drivers: [
          { code: "no_recent_activity", weight: 40, text: "No activity for 25 days", sources: [] },
          { code: "close_date_passed", weight: 35, text: "Close date passed 3 days ago and the deal is still open", sources: [] },
        ],
        assessedAt: new Date().toISOString(),
      },
    });
    wrap(<DealRiskCard dealId="d" />);
    await waitFor(() => screen.getByText("No activity for 25 days"));
    expect(screen.getByText("high")).toBeTruthy();
    expect(screen.getByText("+40")).toBeTruthy();
  });
});

describe("CopilotPlanCard (N6)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("prepares a plan and shows which steps wait for approval", async () => {
    plan.mockResolvedValue({
      data: {
        planId: "p",
        objective: "x",
        summary: "Enroll the Q4 list.",
        steps: [
          { index: 1, tool: "enroll_list", why: "Start outreach", status: "awaiting_approval", approvalId: "a" },
          { index: 2, tool: "enroll_list", why: "Invented list", status: "not_prepared", error: "unknown listId" },
        ],
        openQuestions: ["Which sequence for EMEA?"],
      },
    });
    wrap(<CopilotPlanCard />);
    fireEvent.change(screen.getByPlaceholderText(/Get the Q4 fintech list/), { target: { value: "Get the Q4 fintech list into outreach" } });
    fireEvent.click(screen.getByRole("button", { name: /Prepare plan/ }));
    await waitFor(() => screen.getByText("Enroll the Q4 list."));
    expect(plan).toHaveBeenCalledWith("Get the Q4 fintech list into outreach");
    expect(screen.getByText("waiting for your approval below")).toBeTruthy();
    expect(screen.getByText("not prepared: unknown listId")).toBeTruthy();
    expect(screen.getByText("Which sequence for EMEA?")).toBeTruthy();
  });
});
