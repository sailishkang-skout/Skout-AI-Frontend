import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ListDetailPage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({ id: "l1" }),
  useSearchParams: () => new URLSearchParams(),
}));
// A guard that refuses every charge: list scoring must not consult it.
const guard = vi.fn(() => false);
vi.mock("@/components/credits/insufficient-credits-modal", () => ({
  useCreditsModal: () => ({ showInsufficientCredits: vi.fn(), closeCreditsModal: vi.fn() }),
  useCreditGuard: () => guard,
  isInsufficientCreditsError: () => false,
  parseCreditsDetails: () => ({}),
  handleCreditsError: () => false,
}));

const api = vi.fn();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => api, useAuthReady: () => true }));

describe("List detail — bulk scoring is free unless AI was used", () => {
  beforeEach(() => {
    guard.mockClear();
    api.mockReset();
    api.mockImplementation(async (path: string) => {
      if (path === "/api/v1/lists/l1")
        return { id: "l1", name: "My list", members: [{ prospectId: "p-1", companyId: "c-1", addedAt: "2026-01-01", snapshot: { fullName: "Person 1" } }], memberCount: 1 };
      if (path === "/api/v1/enrichment/score-list" || path.includes("score-list") || path.includes("/score"))
        return { status: "completed", listId: "l1", scored: 1, creditsUsed: 0, results: [] };
      return { data: [], total: 0 };
    });
  });
  afterEach(() => cleanup());

  it("starts scoring without a credit check", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ListDetailPage />
      </QueryClientProvider>
    );
    const btn = await screen.findByRole("button", { name: /Score all/ });
    await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(btn);
    await waitFor(() => expect(api.mock.calls.some(([p]) => String(p).includes("score") && p !== "/api/v1/lists/l1")).toBe(true));
    expect(guard).not.toHaveBeenCalled();
  });
});
