import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DevelopersSettingsPage from "./page";
import type { ApiAddonStatus } from "@/lib/developer-api";

const mockGetAddon = vi.fn();
const mockEnableAddon = vi.fn();
vi.mock("@/lib/developer-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/developer-api")>()),
  useDeveloperApi: () => ({ getAddon: mockGetAddon, enableAddon: mockEnableAddon, listKeys: vi.fn().mockResolvedValue({ data: [] }) }),
}));

let mockRole: string | undefined = "owner";
vi.mock("@/lib/workspace-role", () => ({
  useWorkspaceRole: () => ({ role: mockRole, userId: "user-1", isLoading: false }),
}));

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
};
const ON: ApiAddonStatus = { ...OFF, enabled: true, enabledAt: "2026-11-30T10:00:00.000Z", acceptedTermsVersion: "2026-11-25", canCreateTestKeys: true };

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <DevelopersSettingsPage />
    </QueryClientProvider>
  );
}

describe("Settings → Developers: enable API add-on (PAPI-080)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRole = "owner";
  });
  afterEach(() => cleanup());

  it("explains the add-on is free and calls use Data Credits", async () => {
    mockGetAddon.mockResolvedValue(OFF);
    renderPage();
    expect(await screen.findByText(/The add-on is free/)).toBeTruthy();
    expect(screen.getByText(/use[s]? Data Credits/)).toBeTruthy();
  });

  it("the owner must accept the terms before the enable button works, and it sends the current terms version", async () => {
    mockGetAddon.mockResolvedValue(OFF);
    mockEnableAddon.mockResolvedValue(ON);
    renderPage();
    const button = (await screen.findByRole("button", { name: "Enable API add-on" })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByRole("link", { name: /Skout API terms/ }).getAttribute("href")).toMatch(/api-terms/);

    fireEvent.click(screen.getByRole("checkbox"));
    expect(button.disabled).toBe(false);
    fireEvent.click(button);

    await waitFor(() => expect(mockEnableAddon).toHaveBeenCalledWith("2026-11-25"));
    expect(await screen.findByText("Enabled", { selector: "span" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enable API add-on" })).toBeNull();
  });

  it.each(["admin", "member"])("a %s sees the status but no enable button", async (role) => {
    mockRole = role;
    mockGetAddon.mockResolvedValue(OFF);
    renderPage();
    expect(await screen.findByText(/Only the workspace owner can enable/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enable API add-on" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("shows an error when enabling fails and keeps the button", async () => {
    mockGetAddon.mockResolvedValue(OFF);
    mockEnableAddon.mockRejectedValue(new Error("boom"));
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Enable API add-on" }));
    expect(await screen.findByText(/Could not enable the API add-on/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enable API add-on" })).toBeTruthy();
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
  });

  it("PAPI-081: no key management before the add-on is enabled, even for the owner", async () => {
    mockGetAddon.mockResolvedValue(OFF);
    renderPage();
    await screen.findByRole("button", { name: "Enable API add-on" });
    expect(screen.queryByText("API keys")).toBeNull();
  });

  it("an enabled workspace shows the enabled state, with no button for anyone", async () => {
    mockGetAddon.mockResolvedValue(ON);
    renderPage();
    expect(await screen.findByText(/Create an API key to make your first call/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Enable API add-on" })).toBeNull();
  });
});
