import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { IntegrationItem } from "@/lib/integrations";
import DataProvidersSettingsPage from "./page";

vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useAuthReady: () => true }));
const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), remove: vi.fn(), test: vi.fn() }));
vi.mock("@/lib/integrations", () => ({ useIntegrationsApi: () => api }));
const role = vi.hoisted(() => ({ permissions: new Set<string>() }));
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ permissions: role.permissions, hasPermission: (p: string) => role.permissions.has(p), isLoading: false }) }));
vi.mock("@/components/layout/demo-banner", () => ({ DemoBanner: () => null }));

const item = (provider: string, name: string, over: Partial<IntegrationItem> = {}): IntegrationItem => ({
  provider, name, description: `${name} data`, docsUrl: "https://example.com", category: "enrichment", connected: false, testable: true, keyHint: null, status: null, lastValidatedAt: null, creditDiscount: "25% off", ...over,
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DataProvidersSettingsPage />
    </QueryClientProvider>
  );
const type = (value: string) => fireEvent.change(screen.getByLabelText("API key"), { target: { value } });
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

describe("Data providers settings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    role.permissions = new Set(["workspace:manage"]);
    api.list.mockResolvedValue({ data: [item("hunter", "Hunter.io"), { ...item("unipile", "Unipile"), category: "messaging" }] });
  });
  afterEach(() => cleanup());

  it("lists data providers only", async () => {
    show();
    await screen.findByText("Hunter.io");
    expect(screen.queryByText("Unipile")).toBeNull();
  });

  it("saves a key and clears it from the screen", async () => {
    api.save.mockResolvedValue({ data: item("hunter", "Hunter.io", { connected: true }) });
    show();
    await screen.findByText("Hunter.io");
    type("secret-key-123456");
    await press("Save key");
    expect(api.save).toHaveBeenCalledWith("hunter", "secret-key-123456", undefined);
    await screen.findByText(/Hunter.io connected/);
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("");
  });

  it("shows what the API says is wrong with a refused key", async () => {
    api.save.mockRejectedValue(new ApiError("invalid_api_key", 400, { message: "invalid_api_key", details: { message: "Hunter.io rejected this key. Check it." } }));
    show();
    await screen.findByText("Hunter.io");
    type("wrong-key-123456");
    await press("Save key");
    await screen.findByText("Hunter.io rejected this key. Check it.");
  });

  it("marks a rejected key and an untested one, and offers no test where none exists", async () => {
    api.list.mockResolvedValue({
      data: [
        item("wiza", "Wiza", { connected: true, status: "error", keyHint: "••••1111" }),
        item("kaspr", "Kaspr", { connected: true, status: "unverified", testable: false, keyHint: "••••2222" }),
      ],
    });
    show();
    await screen.findByText("Key rejected ••••1111");
    expect(screen.getByText("Saved, not tested ••••2222")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Test connection" })).toHaveLength(1);
    expect(screen.getByText(/Kaspr keys can't be tested/)).toBeTruthy();
  });

  it("gives someone who can't manage the workspace no key controls", async () => {
    role.permissions = new Set(["enrichment:read"]);
    api.list.mockResolvedValue({ data: [item("hunter", "Hunter.io", { connected: true, status: "active", keyHint: "••••9999" })] });
    show();
    await screen.findByText("Connected ••••9999");
    await waitFor(() => expect(screen.getByText(/Only workspace owners and admins/)).toBeTruthy());
    expect(screen.queryByLabelText("API key")).toBeNull();
    for (const name of ["Update key", "Test connection", "Remove"]) expect(screen.queryByRole("button", { name })).toBeNull();
  });
});
