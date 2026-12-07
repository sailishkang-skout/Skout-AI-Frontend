import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DevelopersSettingsPage from "./page";
import type { ApiAddonRequest, ApiAddonStatus } from "@/lib/developer-api";

const mockGetAddon = vi.fn();
const mockRequestAddon = vi.fn();
const mockApprove = vi.fn();
const mockReject = vi.fn();
vi.mock("@/lib/developer-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/developer-api")>()),
  useDeveloperApi: () => ({
    getAddon: mockGetAddon,
    requestAddon: mockRequestAddon,
    approveAddonRequest: mockApprove,
    rejectAddonRequest: mockReject,
    listKeys: vi.fn().mockResolvedValue({ data: [] }),
    getUsage: vi.fn().mockResolvedValue({ data: { credits: { balance: 0, held: 0, available: 0 }, spent: { today: 0, this_month: 0 }, daily: [], recent: [], prices: {} } }),
  }),
}));

// Step-up: the test stands in for the password prompt, which hands back this token (or is cancelled).
const stepUp = vi.hoisted(() => ({ cancel: false, calls: 0 }));
vi.mock("@/hooks/use-step-up", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-step-up")>();
  return {
    ...actual,
    useStepUp: () => ({
      withStepUp: <T,>(a: () => Promise<T>) => a(),
      requireStepUp: async <T,>(action: (t: string) => Promise<T>) => {
        stepUp.calls += 1;
        if (stepUp.cancel) throw new Error("Step-up cancelled");
        return action("reauth-token");
      },
      stepUpModal: null,
    }),
  };
});

let mockRole: string | undefined = "owner";
vi.mock("@/lib/workspace-role", () => ({
  useWorkspaceRole: () => ({ role: mockRole, userId: "user-1", isLoading: false }),
}));

vi.mock("@/components/billing/credit-pack-picker", () => ({ CreditPackPicker: () => <div data-testid="credit-pack-picker" /> }));

vi.mock("@/lib/team", () => ({
  useWorkspaceMembers: () => ({ data: { data: [] } }),
}));

vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  useAuthReady: () => true,
}));

const OFF: ApiAddonStatus = {
  enabled: false,
  enabledAt: null,
  disabledReason: null,
  currentTermsVersion: "2026-11-25",
  acceptedTermsVersion: null,
  canCreateTestKeys: false,
  canCreateLiveKeys: false,
  liveKeyBlock: "addon_disabled",
  request: null,
};
const ON: ApiAddonStatus = { ...OFF, enabled: true, enabledAt: "2026-11-30T10:00:00.000Z", acceptedTermsVersion: "2026-11-25", canCreateTestKeys: true };

const REQUEST: ApiAddonRequest = {
  id: "11111111-1111-4111-8111-111111111111",
  workspace_id: "ws-1",
  status: "pending_workspace_admin",
  requested_by: "user-2",
  requested_by_email: "riya@acme.test",
  requested_at: "2026-11-30T09:00:00.000Z",
  request_note: "Enrich leads in HubSpot",
  admin_decided_by: null,
  admin_decided_at: null,
  terms_version: null,
  ops_decided_at: null,
  decision_note: null,
};
const withRequest = (over: Partial<ApiAddonRequest>): ApiAddonStatus => ({ ...OFF, request: { ...REQUEST, ...over } });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <DevelopersSettingsPage />
    </QueryClientProvider>
  );
}

describe("Settings → Developers: API add-on approval flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRole = "owner";
    stepUp.cancel = false;
    stepUp.calls = 0;
  });
  afterEach(() => cleanup());

  it("explains the add-on is free and calls use Data Credits", async () => {
    mockGetAddon.mockResolvedValue(OFF);
    renderPage();
    expect(await screen.findByText(/The add-on is free/)).toBeTruthy();
    expect(screen.getByText(/use[s]? Data Credits/)).toBeTruthy();
  });

  it("nobody gets a one-click enable button any more", async () => {
    for (const role of ["owner", "admin", "member"]) {
      mockRole = role;
      mockGetAddon.mockResolvedValue(OFF);
      renderPage();
      await screen.findByRole("button", { name: "Request API access" });
      expect(screen.queryByRole("button", { name: /Enable API add-on/ })).toBeNull();
      cleanup();
    }
  });

  it.each(["member"])("a %s can only ask: no terms checkbox, no step-up, the request goes to an owner or admin", async (role) => {
    mockRole = role;
    mockGetAddon.mockResolvedValue(OFF);
    mockRequestAddon.mockResolvedValue({ data: { ...REQUEST, requested_by: "user-1" } });
    renderPage();
    const button = await screen.findByRole("button", { name: "Request API access" });
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText(/A workspace owner or admin approves it first/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/Enrich leads/), { target: { value: "CRM sync" } });
    fireEvent.click(button);
    await waitFor(() => expect(mockRequestAddon).toHaveBeenCalledWith({ note: "CRM sync" }));
    expect(stepUp.calls).toBe(0);
  });

  it.each(["admin", "owner"])("an %s's own request needs the terms ticked and a step-up, and sends the terms version with the token", async (role) => {
    // ADD-2: the Owner too; a workspace with only its Owner must be able to get the add-on.
    mockRole = role;
    mockGetAddon.mockResolvedValue(OFF);
    mockRequestAddon.mockResolvedValue({ data: { ...REQUEST, status: "pending_ops" } });
    renderPage();
    const button = (await screen.findByRole("button", { name: "Request API access" })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByRole("link", { name: /Skout API terms/ }).getAttribute("href")).toMatch(/api-terms/);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(mockRequestAddon).toHaveBeenCalledWith({ note: undefined, termsVersion: "2026-11-25" }, "reauth-token"));
    expect(stepUp.calls).toBe(1);
  });

  it("a member's pending request shows 'waiting for an owner or admin' to Members, with no approve button", async () => {
    for (const role of ["member"]) {
      mockRole = role;
      mockGetAddon.mockResolvedValue(withRequest({}));
      renderPage();
      expect(await screen.findByTestId("addon-pending-admin")).toBeTruthy();
      expect(screen.getByText(/riya@acme.test asked/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Approve request" })).toBeNull();
      cleanup();
    }
  });

  it.each(["admin", "owner"])("an %s reviews the request: approve needs the terms and a step-up", async (role) => {
    mockRole = role;
    mockGetAddon.mockResolvedValue(withRequest({}));
    mockApprove.mockResolvedValue({ data: { ...REQUEST, status: "pending_ops" } });
    renderPage();
    expect(await screen.findByTestId("addon-admin-review")).toBeTruthy();
    expect(screen.getByText(/Enrich leads in HubSpot/)).toBeTruthy();
    const approve = screen.getByRole("button", { name: "Approve request" }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(approve);
    await waitFor(() => expect(mockApprove).toHaveBeenCalledWith(REQUEST.id, "2026-11-25", "reauth-token"));
  });

  it("cancelling the step-up approves nothing and shows no error", async () => {
    mockRole = "admin";
    stepUp.cancel = true;
    mockGetAddon.mockResolvedValue(withRequest({}));
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Approve request" }));
    await waitFor(() => expect(stepUp.calls).toBe(1));
    expect(mockApprove).not.toHaveBeenCalled();
    expect(screen.queryByText(/Could not approve/)).toBeNull();
  });

  it("an admin rejects with a reason", async () => {
    mockRole = "admin";
    mockGetAddon.mockResolvedValue(withRequest({}));
    mockReject.mockResolvedValue({ data: { ...REQUEST, status: "rejected" } });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const confirm = screen.getByRole("button", { name: "Reject request" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/don't need API access/), { target: { value: "Not now" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(mockReject).toHaveBeenCalledWith(REQUEST.id, "Not now"));
  });

  it("waiting for Skout's team: everyone sees the final-check message and no buttons", async () => {
    for (const role of ["owner", "admin", "member"]) {
      mockRole = role;
      mockGetAddon.mockResolvedValue(withRequest({ status: "pending_ops" }));
      renderPage();
      expect(await screen.findByTestId("addon-pending-ops")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /Request API access|Approve request/ })).toBeNull();
      cleanup();
    }
  });

  it("a rejected request shows the reason and lets them ask again", async () => {
    mockRole = "member";
    mockGetAddon.mockResolvedValue(withRequest({ status: "rejected", decision_note: "Use case unclear" }));
    renderPage();
    expect(await screen.findByText(/not approved: Use case unclear/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Request API access" })).toBeTruthy();
  });

  it("shows an error when the request fails and keeps the button", async () => {
    mockRole = "member";
    mockGetAddon.mockResolvedValue(OFF);
    mockRequestAddon.mockRejectedValue(new Error("boom"));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Request API access" }));
    expect(await screen.findByText(/Could not send the request/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Request API access" })).toBeTruthy();
  });

  it.each([
    ["owner", true],
    ["admin", true],
    ["member", false],
  ])("PAPI-081: a %s %s see API key management once the add-on is on", async (role, sees) => {
    mockRole = role;
    mockGetAddon.mockResolvedValue(ON);
    renderPage();
    await screen.findByText(/Create an API key to make your first call/);
    expect(Boolean(screen.queryByText("API keys"))).toBe(sees);
    expect(Boolean(screen.queryByText("Usage"))).toBe(sees); // PAPI-083
    expect(Boolean(screen.queryByTestId("credit-pack-picker"))).toBe(sees); // PAPI-084
    expect(Boolean(screen.queryByText("Quickstart"))).toBe(sees); // PAPI-085
  });

  it("PAPI-081: no key management before the add-on is enabled", async () => {
    mockRole = "admin";
    mockGetAddon.mockResolvedValue(withRequest({ status: "pending_ops" }));
    renderPage();
    await screen.findByTestId("addon-pending-ops");
    expect(screen.queryByText("API keys")).toBeNull();
  });
});
