import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProspectsSearchPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
// A guard that refuses every charge: scoring must not depend on it.
const guard = vi.fn(() => false);
vi.mock("@/components/credits/insufficient-credits-modal", () => ({
  useCreditsModal: () => ({ showInsufficientCredits: vi.fn(), closeCreditsModal: vi.fn() }),
  useCreditGuard: () => guard,
  isInsufficientCreditsError: () => false,
  parseCreditsDetails: () => ({}),
  handleCreditsError: () => false,
}));
vi.mock("@/lib/access", () => ({ useFeatureOn: () => false }));

const api = vi.fn();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => api, useAuthReady: () => true }));

describe("Search — scoring is free unless AI was used", () => {
  beforeEach(() => {
    guard.mockClear();
    api.mockReset();
    api.mockImplementation(async (path: string) => {
      if (path === "/api/v1/search/prospects")
        return { results: [{ prospectId: "p-1", companyId: "c-1", fullName: "Person 1", title: "CTO" }], total: 1, page: 1, pageSize: 25 };
      if (path === "/api/v1/enrichment/score") return { prospectId: "p-1", icpScore: 70, creditsUsed: 0 };
      if (path === "/api/v1/workspace/icp") return { config: { titles: ["CTO"] } };
      if (path === "/api/v1/me") return { permissions: [] };
      return { scores: {}, data: [], total: 0 };
    });
  });
  afterEach(() => cleanup());

  it("scores with a refusing credit guard", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ProspectsSearchPage />
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByLabelText("Select Person 1");
    fireEvent.click(await screen.findByRole("button", { name: /Score/ }));
    await waitFor(() => expect(api.mock.calls.some(([p]) => p === "/api/v1/enrichment/score")).toBe(true));
    expect(guard).not.toHaveBeenCalledWith(2);
  });
});
