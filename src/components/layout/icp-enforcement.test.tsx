import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ replace: vi.fn(), get: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => "/dashboard",
}));
vi.mock("@/lib/icp", () => ({ useIcpApi: () => ({ get: mocks.get }) }));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  useAuthReady: () => true,
}));

import { IcpEnforcement } from "./icp-enforcement";

const START = 1_000_000;
const done = {
  config: {
    onboarding: {
      completedAt: "2026-11-01T00:00:00.000Z",
      company: { name: "Acme", industry: "SaaS", size: "11-50" },
      goals: ["Generate leads"],
      icp: { industries: ["Software"] },
      people: { seniorities: ["vp"] },
      market: ["B2B"],
      leadVolume: "500/month",
    },
  },
};
const notDone = { config: {} };
const never = () => new Promise(() => {});

function renderGate(cached?: { data: unknown; at: number }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (cached) client.setQueryData(["icp"], cached.data, { updatedAt: cached.at });
  return render(
    <QueryClientProvider client={client}>
      <IcpEnforcement verifiedSince={START}>
        <p>app</p>
      </IcpEnforcement>
    </QueryClientProvider>
  );
}

describe("IcpEnforcement — check started early by AccessGate", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("opens straight away on a completed profile fetched this visit", () => {
    mocks.get.mockImplementation(never);
    renderGate({ data: done, at: START + 5 });
    expect(screen.getByText("app")).toBeTruthy();
  });

  it("waits for a fresh check when the cached profile is from before this visit", () => {
    mocks.get.mockImplementation(never);
    renderGate({ data: done, at: START - 5 });
    expect(screen.queryByText("app")).toBeNull();
  });

  it("never opens early on an incomplete profile, and sends it to onboarding once confirmed", async () => {
    mocks.get.mockResolvedValue(notDone);
    renderGate({ data: notDone, at: START + 5 });
    expect(screen.queryByText("app")).toBeNull();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/onboarding"));
  });

  it("redirects if the recheck finds the profile is no longer complete", async () => {
    mocks.get.mockResolvedValue(notDone);
    renderGate({ data: done, at: START + 5 });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/onboarding"));
  });

  it("stays closed when the check fails", async () => {
    mocks.get.mockRejectedValue(new Error("nope"));
    renderGate();
    await screen.findByText("Unable to verify setup", {}, { timeout: 4000 });
    expect(screen.queryByText("app")).toBeNull();
  });
});
