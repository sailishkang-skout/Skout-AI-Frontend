import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DexterPage from "./page";

// Everything else on the page stays loading; only the autonomy summary is under test.
vi.mock("@/lib/dexter-platform", async () => {
  const actual = await vi.importActual<typeof import("@/lib/dexter-platform")>("@/lib/dexter-platform");
  const pending = new Proxy({}, { get: () => () => new Promise(() => {}) });
  return { ...actual, useDexterPlatformApi: () => pending };
});
const autonomy = vi.fn();
vi.mock("@/lib/governance", async () => {
  const actual = await vi.importActual<typeof import("@/lib/governance")>("@/lib/governance");
  return { ...actual, useGovernanceApi: () => ({ autonomy }) };
});
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useAuthReady: () => true };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dexter",
}));

describe("Dexter — automation settings card", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows each action's autonomy level read-only and sends people to Autonomy settings to change it", async () => {
    autonomy.mockResolvedValue({
      data: {
        killSwitch: true,
        levels: [
          { level: 1, name: "Recommend", mode: "ask" },
          { level: 3, name: "Execute with permission", mode: "approve" },
          { level: 4, name: "Bounded autonomous", mode: "auto" },
        ],
        actions: [
          { actionKey: "dexter.enroll_list", mode: "approve", level: 3, defaultLevel: 3, limits: {}, source: "default" },
          { actionKey: "sequence.enroll", mode: "auto", level: 4, defaultLevel: 4, limits: { dailyCap: 50 }, source: "workspace" },
        ],
      },
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DexterPage />
      </QueryClientProvider>
    );

    await waitFor(() => screen.getByTestId("autonomy-summary-dexter.enroll_list"));
    expect(screen.getByText("3 · Execute with permission")).toBeTruthy();
    expect(screen.getByText("4 · Bounded autonomous · cap 50/day")).toBeTruthy();
    expect(screen.getByText(/Kill switch is on/)).toBeTruthy();
    // No one-click mode buttons that the server would reject without a reason.
    expect(screen.queryByRole("button", { name: /^approve$/i })).toBeNull();
    expect(screen.getByRole("link", { name: /Change in Autonomy settings/ }).getAttribute("href")).toBe("/settings/automation-policy");
  });
});
