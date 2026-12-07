import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiKeysCard } from "./api-keys-card";
import type { ApiAddonStatus, ApiKeyView } from "@/lib/developer-api";

const api = {
  listKeys: vi.fn(),
  createKey: vi.fn(),
  rotateKey: vi.fn(),
  revokeKey: vi.fn(),
};
vi.mock("@/lib/developer-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/developer-api")>()),
  useDeveloperApi: () => api,
}));
vi.mock("@/lib/team", () => ({
  useWorkspaceMembers: () => ({ data: { data: [{ userId: "user-2", email: "asha@example.com", fullName: "Asha Rao", role: "admin", joinedAt: "" }] } }),
}));

const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY + 3_600_000).toISOString();

function key(over: Partial<ApiKeyView>): ApiKeyView {
  return {
    id: "k1",
    name: "CRM sync",
    type: "test",
    masked_key: "sk_test_abc123_••••",
    scopes: ["search:read"],
    ip_allowlist: [],
    daily_credit_cap: null,
    monthly_credit_cap: null,
    status: "active",
    created_by: "user-1",
    created_at: "2026-11-01T00:00:00.000Z",
    expires_at: inDays(60),
    grace_until: null,
    last_used_at: null,
    last_used_ip: null,
    revoked_at: null,
    revoke_reason: null,
    replaced_by: null,
    ...over,
  };
}

const FULL_KEY = "sk_test_abc123_SuperSecretValueThatMustDisappear";
const ADDON: ApiAddonStatus = {
  enabled: true,
  enabledAt: "2026-11-30T00:00:00.000Z",
  disabledReason: null,
  currentTermsVersion: "2026-11-25",
  acceptedTermsVersion: "2026-11-25",
  canCreateTestKeys: true,
  canCreateLiveKeys: true,
  liveKeyBlock: null,
  request: null,
};

function renderCard(addon: ApiAddonStatus = ADDON) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={qc}>
      <ApiKeysCard addon={addon} currentUserId="user-1" />
    </QueryClientProvider>
  );
  return { ...utils, qc };
}

describe("API keys card (PAPI-081)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listKeys.mockResolvedValue({ data: [], your_ip: "198.51.100.23" });
  });
  afterEach(() => cleanup());

  it("lists keys with name, masked key, type, scopes, last used, expiry, creator and status; highlights keys expiring within 14 days", async () => {
    api.listKeys.mockResolvedValue({
      data: [
        key({ id: "a", name: "Soon", expires_at: inDays(10), created_by: "user-1" }),
        key({ id: "b", name: "Later", type: "live", masked_key: "sk_live_xyz789_••••", expires_at: inDays(40), created_by: "user-2", last_used_at: "2026-11-29T10:00:00.000Z" }),
        key({ id: "c", name: "Old", status: "revoked", created_by: "gone" }),
      ],
    });
    renderCard();
    const soon = (await screen.findByText("Soon")).closest("tr")!;
    const later = screen.getByText("Later").closest("tr")!;
    const old = screen.getByText("Old").closest("tr")!;

    expect(within(soon).getByText("10 days").getAttribute("data-expiring-soon")).toBe("true");
    expect(within(later).getByText("40 days").getAttribute("data-expiring-soon")).toBeNull();
    expect(within(later).getByText("sk_live_xyz789_••••")).toBeTruthy();
    expect(within(later).getByText("Live")).toBeTruthy();
    expect(within(soon).getByText("You")).toBeTruthy();
    expect(within(later).getByText("Asha Rao")).toBeTruthy();
    expect(within(old).getByText("Former member")).toBeTruthy();
    expect(within(old).getByText("Revoked")).toBeTruthy();
    expect(within(old).queryByRole("button", { name: /Rotate/ })).toBeNull(); // no actions on a revoked key
  });

  it("PAPI-092: a key Skout suspended shows why, and can't be rotated or revoked here", async () => {
    api.listKeys.mockResolvedValue({ data: [key({ id: "s", name: "Paused", status: "suspended", suspended_reason: "Unusual traffic" })] });
    renderCard();
    const row = (await screen.findByText("Paused")).closest("tr")!;
    expect(within(row).getByText("Suspended by Skout")).toBeTruthy();
    expect(within(row).getByText(/Unusual traffic. Contact support/)).toBeTruthy();
    expect(within(row).queryByRole("button", { name: /Rotate|Revoke/ })).toBeNull();
  });

  it("creates a key, shows the full key once with a copy button and warning, and removes it from the DOM when the dialog closes", async () => {
    api.createKey.mockResolvedValue({ data: { ...key({ name: "New" }), key: FULL_KEY }, notice: "" });
    const { qc } = renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
    fireEvent.change(screen.getByPlaceholderText(/CRM sync/), { target: { value: "New" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Email verification/ }));
    fireEvent.change(screen.getByPlaceholderText(/203\.0\.113\.10/), { target: { value: "203.0.113.10, 198.51.100.0/24" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create key" }));

    await waitFor(() =>
      expect(api.createKey).toHaveBeenCalledWith(
        {
          name: "New",
          type: "test",
          scopes: ["search:read", "email:verify"],
          ip_allowlist: ["203.0.113.10", "198.51.100.0/24"],
          expires_in_days: 90,
          daily_credit_cap: null,
          monthly_credit_cap: null,
        }
      )
    );
    expect((await screen.findByTestId("new-api-key")).textContent).toBe(FULL_KEY);
    expect(screen.getByText(/You won't be able to see it again/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy key" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "I've saved the key" }));
    await waitFor(() => expect(screen.queryByTestId("new-api-key")).toBeNull());
    expect(document.body.innerHTML).not.toContain(FULL_KEY);
    expect(JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(FULL_KEY);
  });

  it("validates the form: expiry over 90 days and no scopes are refused before calling the API", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
    fireEvent.change(screen.getByPlaceholderText(/CRM sync/), { target: { value: "X" } });
    fireEvent.change(screen.getByDisplayValue("90"), { target: { value: "91" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create key" }));
    expect(await screen.findByText(/between 1 and 90 days/)).toBeTruthy();

    fireEvent.change(screen.getByDisplayValue("91"), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /People search/ })); // untick the only scope
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create key" }));
    expect(await screen.findByText(/at least one scope/)).toBeTruthy();
    expect(api.createKey).not.toHaveBeenCalled();
  });

  it("F-6: pre-fills the creator's IP, and refuses an empty allowlist", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
    const ips = screen.getByPlaceholderText(/203\.0\.113\.10/) as HTMLTextAreaElement;
    await waitFor(() => expect(ips.value).toBe("198.51.100.23"));
    fireEvent.change(screen.getByPlaceholderText(/CRM sync/), { target: { value: "X" } });
    fireEvent.change(ips, { target: { value: " " } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create key" }));
    expect(await screen.findByText(/at least one IP address/)).toBeTruthy();
    expect(api.createKey).not.toHaveBeenCalled();
  });

  it("disables the live option with the reason when live keys aren't allowed yet", async () => {
    renderCard({ ...ADDON, canCreateLiveKeys: false, liveKeyBlock: "live_access_not_enabled" });
    fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
    expect((screen.getByRole("option", { name: /Live/ }) as HTMLOptionElement).disabled).toBe(true);
    expect(screen.getByText(/once the workspace buys credits/)).toBeTruthy();
  });

  it("rotates with the chosen grace period and shows the new key once", async () => {
    api.listKeys.mockResolvedValue({ data: [key({ id: "k1", name: "CRM sync" })] });
    api.rotateKey.mockResolvedValue({ data: { old: key({ status: "grace" }), replacement: { ...key({ id: "k2" }), key: FULL_KEY } }, notice: "" });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Rotate CRM sync" }));
    fireEvent.change(screen.getByLabelText("Grace period"), { target: { value: "168" } });
    fireEvent.click(screen.getByRole("button", { name: "Rotate key" }));

    await waitFor(() => expect(api.rotateKey).toHaveBeenCalledWith("k1", 168));
    expect((await screen.findByTestId("new-api-key")).textContent).toBe(FULL_KEY);
    fireEvent.click(screen.getByRole("button", { name: "I've saved the key" }));
    await waitFor(() => expect(document.body.innerHTML).not.toContain(FULL_KEY));
  });

  describe("step-up before live keys (PAPI-082)", () => {
    function renderWithStepUp(requireStepUp: ReturnType<typeof vi.fn>) {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
      return render(
        <QueryClientProvider client={qc}>
          <ApiKeysCard addon={ADDON} currentUserId="user-1" requireStepUp={requireStepUp as never} />
        </QueryClientProvider>
      );
    }
    const createAs = async (type: "test" | "live") => {
      fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
      fireEvent.change(screen.getByPlaceholderText(/CRM sync/), { target: { value: "Prod" } });
      fireEvent.change(within(screen.getByRole("dialog")).getByRole("combobox"), { target: { value: type } });
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create key" }));
    };

    it("creating a live key goes through step-up first and sends its token", async () => {
      const requireStepUp = vi.fn(async (action: (t: string) => Promise<unknown>) => action("reauth-token-1"));
      api.createKey.mockResolvedValue({ data: { ...key({ type: "live" }), key: "sk_live_abc123_secret" }, notice: "" });
      renderWithStepUp(requireStepUp);
      await createAs("live");
      await waitFor(() => expect(requireStepUp).toHaveBeenCalledTimes(1));
      expect(api.createKey).toHaveBeenCalledWith(expect.objectContaining({ type: "live" }), "reauth-token-1");
    });

    it("a test key never asks for step-up", async () => {
      const requireStepUp = vi.fn();
      api.createKey.mockResolvedValue({ data: { ...key({}), key: FULL_KEY }, notice: "" });
      renderWithStepUp(requireStepUp);
      await createAs("test");
      await waitFor(() => expect(api.createKey).toHaveBeenCalled());
      expect(requireStepUp).not.toHaveBeenCalled();
    });

    it("cancelling the step-up creates nothing and shows no error", async () => {
      const requireStepUp = vi.fn().mockRejectedValue(new Error("Step-up cancelled"));
      renderWithStepUp(requireStepUp);
      await createAs("live");
      await waitFor(() => expect(requireStepUp).toHaveBeenCalled());
      expect(api.createKey).not.toHaveBeenCalled();
      expect(screen.queryByText(/Could not create the key/)).toBeNull();
      expect(screen.getByRole("dialog")).toBeTruthy(); // the form stays open to try again
    });

    it("rotating a live key goes through step-up; rotating a test key doesn't", async () => {
      const requireStepUp = vi.fn(async (action: (t: string) => Promise<unknown>) => action("reauth-token-2"));
      api.listKeys.mockResolvedValue({ data: [key({ id: "L", name: "Live one", type: "live" }), key({ id: "T", name: "Test one" })] });
      api.rotateKey.mockResolvedValue({ data: { old: key({}), replacement: { ...key({ id: "n" }), key: FULL_KEY } }, notice: "" });
      renderWithStepUp(requireStepUp);

      fireEvent.click(await screen.findByRole("button", { name: "Rotate Live one" }));
      fireEvent.click(screen.getByRole("button", { name: "Rotate key" }));
      await waitFor(() => expect(api.rotateKey).toHaveBeenCalledWith("L", 24, "reauth-token-2"));
      fireEvent.click(await screen.findByRole("button", { name: "I've saved the key" }));

      fireEvent.click(await screen.findByRole("button", { name: "Rotate Test one" }));
      fireEvent.click(screen.getByRole("button", { name: "Rotate key" }));
      await waitFor(() => expect(api.rotateKey).toHaveBeenCalledWith("T", 24));
      expect(requireStepUp).toHaveBeenCalledTimes(1);
    });
  });

  it("revokes only with a reason", async () => {
    api.listKeys.mockResolvedValue({ data: [key({ id: "k1", name: "CRM sync" })] });
    api.revokeKey.mockResolvedValue({ data: key({ status: "revoked" }) });
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Revoke CRM sync" }));
    const confirm = screen.getByRole("button", { name: "Revoke key" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/Leaked/), { target: { value: "Leaked in a log" } });
    fireEvent.click(confirm);
    await waitFor(() => expect(api.revokeKey).toHaveBeenCalledWith("k1", "Leaked in a log"));
  });
});
