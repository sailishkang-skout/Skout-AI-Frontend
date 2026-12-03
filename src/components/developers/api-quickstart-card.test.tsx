import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiKeyView } from "@/lib/developer-api";
import { ApiQuickstartCard, quickstartKey, quickstartSnippet } from "./api-quickstart-card";

const mockListKeys = vi.fn();
vi.mock("@/lib/developer-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/developer-api")>()),
  useDeveloperApi: () => ({ listKeys: mockListKeys }),
}));

function key(over: Partial<ApiKeyView>): ApiKeyView {
  return {
    id: "k",
    name: "Key",
    type: "test",
    masked_key: "sk_test_aaaaaaaaaaaa_••••",
    scopes: ["usage:read"],
    ip_allowlist: [],
    daily_credit_cap: null,
    monthly_credit_cap: null,
    status: "active",
    created_by: null,
    created_at: "2026-11-01T00:00:00.000Z",
    expires_at: "2027-01-01T00:00:00.000Z",
    grace_until: null,
    last_used_at: null,
    last_used_ip: null,
    revoked_at: null,
    revoke_reason: null,
    replaced_by: null,
    ...over,
  };
}

const FULL_SECRET = "sk_live_bbbbbbbbbbbb_ThisIsTheSecretPart";

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ApiQuickstartCard />
    </QueryClientProvider>
  );
}

describe("quickstart helpers (PAPI-085)", () => {
  it("uses a usable test key only: live keys sign requests (F-6), so a Bearer curl can't use them", () => {
    const live = key({ id: "l", type: "live", masked_key: "sk_live_bbbbbbbbbbbb_••••" });
    const test = key({ id: "t" });
    expect(quickstartKey([live, test])?.id).toBe("t");
    expect(quickstartKey([live, key({ id: "t", status: "revoked" })])).toBeNull();
    expect(quickstartKey([key({ status: "expired" })])).toBeNull();
  });

  it("builds curl against the public base URL with the masked key", () => {
    const usage = quickstartSnippet("usage", "sk_test_aaaaaaaaaaaa_••••");
    expect(usage).toContain('export SKOUT_API_KEY="sk_test_aaaaaaaaaaaa_••••"');
    expect(usage).toContain("curl https://www.skoutai.io/api/public/v1/usage");
    expect(usage).toContain('Authorization: Bearer $SKOUT_API_KEY');
    const search = quickstartSnippet("search", "x");
    expect(search).toContain("https://www.skoutai.io/api/public/v1/people/search");
    expect(search).toContain('"limit": 5');
  });
});

describe("ApiQuickstartCard (PAPI-085)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("shows the masked key, never a full key, and links to the docs", async () => {
    mockListKeys.mockResolvedValue({ data: [key({ name: "CI key" })] });
    renderCard();
    await waitFor(() => expect(screen.getByTestId("quickstart-snippet").textContent).toContain("sk_test_aaaaaaaaaaaa_••••"));
    expect(screen.getByText(/uses your key "CI key"/)).toBeTruthy();
    expect(document.body.textContent).not.toContain(FULL_SECRET);
    expect(screen.getByRole("link", { name: /API docs/ }).getAttribute("href")).toMatch(/docs\/api/);
  });

  it("uses a placeholder and says to create a key when there are none", async () => {
    mockListKeys.mockResolvedValue({ data: [] });
    renderCard();
    expect(await screen.findByText(/Create a test key above first/)).toBeTruthy();
    expect(screen.getByTestId("quickstart-snippet").textContent).toContain("sk_test_your_key");
  });

  it("switches to the people search example and copies it", async () => {
    mockListKeys.mockResolvedValue({ data: [key({})] });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderCard();
    fireEvent.click(await screen.findByRole("tab", { name: "Search people" }));
    expect(screen.getByTestId("quickstart-snippet").textContent).toContain("/people/search");
    fireEvent.click(screen.getByRole("button", { name: "Copy example" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/people/search")));
  });
});
