import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProspectDetailSheet } from "./prospect-detail-sheet";

const mockApi = vi.fn();
const scoreProspect = vi.fn();

vi.mock("@/lib/api-client", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  formatQueryError: (_e: unknown, fallback: string) => fallback,
  useApiFetch: () => mockApi,
  useAuthReady: () => true,
}));
vi.mock("@/lib/enrichment", () => ({ useEnrichmentApi: () => ({ scoreProspect }), syncCreditsAfterEnrich: vi.fn() }));
vi.mock("@/components/prospects/email-verify-badge", () => ({ EmailVerifyBadge: () => null }));
vi.mock("@/components/signals/signal-badges", () => ({ SignalBadges: () => null }));
vi.mock("@/components/prospects/field-evidence-badge", () => ({ FieldEvidenceBadge: () => null }));
vi.mock("@/components/prospects/generate-draft-from-prospect", () => ({ GenerateDraftFromProspect: () => null }));
vi.mock("@/components/sequences/enroll-from-prospect", () => ({ EnrollFromProspect: () => null }));

const base = { prospectId: "p1", companyId: "c1", fullName: "Ada Lovelace", icpScore: 70 };

const dims = {
  title: { score: 100, matched: true, explanation: "Title matches", counted: true },
  seniority: { score: 80, matched: true, explanation: "Senior", counted: true },
  industry: { score: 0, matched: false, explanation: "Industry unknown", counted: false },
  company_size: { score: 100, matched: true, explanation: "Size fits", counted: true },
  geography: { score: 0, matched: false, explanation: "Not in your ICP", counted: false },
  signals: { score: 50, matched: true, explanation: "Recent funding" },
};

function mount(detail: Record<string, unknown>) {
  mockApi.mockResolvedValue({ ...base, ...detail });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ProspectDetailSheet prospect={base as never} score={{ score: 70 }} open onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe("ProspectDetailSheet score card — coverage, confidence, stale ICP", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("shows 'Based on N of M factors' excluding not-in-ICP and signals", async () => {
    mount({ icpVersion: 2, currentIcpVersion: 2, source: "rules", coverage: 0.6, lowConfidence: false, dimensions: dims });
    expect(await screen.findByText("Based on 3 of 4 factors")).toBeTruthy();
    expect(screen.getByText("Rules")).toBeTruthy();
    expect(screen.queryByText(/ICP changed since this was scored/)).toBeNull();
  });

  it("labels rules+llm as AI-assisted", async () => {
    mount({ icpVersion: 2, currentIcpVersion: 2, source: "rules+llm", coverage: 1, lowConfidence: false, dimensions: dims });
    expect(await screen.findByText("AI-assisted")).toBeTruthy();
  });

  it("shows Low confidence in place of the band label", async () => {
    mount({ icpVersion: 2, currentIcpVersion: 2, source: "rules", coverage: 0.2, lowConfidence: true, dimensions: dims });
    expect(await screen.findByText("Low confidence")).toBeTruthy();
    expect(screen.queryByText(/ fit$/)).toBeNull();
  });

  it("shows the stale banner, and a fresh re-score replaces the number and clears it", async () => {
    scoreProspect.mockResolvedValue({
      prospectId: "p1", icpScore: 85, intentScore: 1, creditsUsed: 0, icpVersion: 3, source: "rules", lowConfidence: false, dimensions: dims,
    });
    mount({ icpVersion: 1, currentIcpVersion: 3, source: "rules", coverage: 1, lowConfidence: false, dimensions: dims });
    expect(await screen.findByText("ICP changed since this was scored")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Re-score now" }));
    await waitFor(() => expect(scoreProspect).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText("ICP changed since this was scored")).toBeNull());
    expect(screen.getByText("85")).toBeTruthy();
  });

  it("renders old rows gracefully with no coverage, badge or banner", async () => {
    mount({ icpVersion: null, currentIcpVersion: 3, source: null, coverage: null, lowConfidence: null, dimensions: null });
    await screen.findByText("Fit Score");
    expect(screen.queryByText(/Based on/)).toBeNull();
    expect(screen.queryByText("Rules")).toBeNull();
    expect(screen.queryByText("AI-assisted")).toBeNull();
    expect(screen.queryByText(/ICP changed/)).toBeNull();
    expect(screen.queryByText("Low confidence")).toBeNull();
  });

  it("hides the coverage line when dimensions lack counted", async () => {
    mount({
      icpVersion: 2, currentIcpVersion: 2, source: "rules", coverage: 1, lowConfidence: false,
      dimensions: { title: { score: 100, matched: true, explanation: "Title matches" } },
    });
    await screen.findByText("Fit Score");
    expect(screen.queryByText(/Based on/)).toBeNull();
  });

  it("renders Not in your ICP rows muted without a bar", async () => {
    mount({ icpVersion: 2, currentIcpVersion: 2, source: "rules", coverage: 1, lowConfidence: false, dimensions: dims });
    const row = (await screen.findByText("Not in your ICP")).closest("[data-dimension]") as HTMLElement;
    expect(row.getAttribute("data-muted")).toBe("true");
    expect(row.querySelector("[data-bar]")).toBeNull();
  });

  it("renders an unknown (counted: false) factor muted without a bar or a red cross, keeping its explanation", async () => {
    mount({
      icpVersion: 2, currentIcpVersion: 2, source: "rules", coverage: 0.8, lowConfidence: false,
      dimensions: { ...dims, signals: { score: 0, matched: false, explanation: "No signals", counted: false } },
    });
    const row = (await screen.findByText("Industry unknown")).closest("[data-dimension]") as HTMLElement;
    expect(row.getAttribute("data-muted")).toBe("true");
    expect(row.querySelector("[data-bar]")).toBeNull();
    expect(row.querySelector(".bg-rose-100")).toBeNull();
    // Intent signals rows keep their bar.
    const signals = screen.getByText("No signals").closest("[data-dimension]") as HTMLElement;
    expect(signals.getAttribute("data-muted")).toBeNull();
    expect(signals.querySelector("[data-bar]")).not.toBeNull();
  });
});
