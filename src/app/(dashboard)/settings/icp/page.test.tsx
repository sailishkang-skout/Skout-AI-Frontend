import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import IcpSettingsPage from "./page";

const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/icp", async (orig) => ({
  ...(await orig<typeof import("@/lib/icp")>()),
  useIcpApi: () => ({ get: api.get, save: api.save }),
}));
vi.mock("@/lib/api-client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api-client")>()),
  useAuthReady: () => true,
}));
vi.mock("@/components/guides/guide-link", () => ({ GuideLink: () => null }));
vi.mock("@/components/layout/demo-banner", () => ({ DemoBanner: () => null }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ICP settings save", () => {
  it("disables Save while the phone threshold is invalid", async () => {
    api.get.mockResolvedValue({ version: 1, config: { industries: [], phoneScoreGate: 30 } });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <IcpSettingsPage />
      </QueryClientProvider>
    );
    const input = (await screen.findByLabelText("Minimum fit score for phone lookup")) as HTMLInputElement;
    const saveBtn = screen.getByRole("button", { name: "Save ICP" }) as HTMLButtonElement;
    await vi.waitFor(() => expect(input.value).toBe("30"));
    expect(saveBtn.disabled).toBe(false);
    fireEvent.change(input, { target: { value: "150" } });
    expect(saveBtn.disabled).toBe(true);
    fireEvent.click(saveBtn);
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "50" } });
    expect(saveBtn.disabled).toBe(false);
  });
});
