import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AutomationPolicyPage from "./page";

const autonomy = vi.fn();
const setLevel = vi.fn();
const setKillSwitch = vi.fn();
vi.mock("@/lib/governance", async () => {
  const actual = await vi.importActual<typeof import("@/lib/governance")>("@/lib/governance");
  return { ...actual, useGovernanceApi: () => ({ autonomy, setLevel, setKillSwitch }) };
});
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useAuthReady: () => true };
});

const SETTINGS = {
  killSwitch: false,
  levels: [
    { level: 0, name: "Observe", mode: "off" },
    { level: 1, name: "Recommend", mode: "ask" },
    { level: 2, name: "Prepare", mode: "draft" },
    { level: 3, name: "Execute with permission", mode: "approve" },
    { level: 4, name: "Bounded autonomous", mode: "auto" },
  ],
  actions: [{ actionKey: "sequence.enroll", mode: "auto", level: 4, defaultLevel: 4, limits: {}, source: "default" }],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AutomationPolicyPage />
    </QueryClientProvider>
  );
}

describe("Autonomy settings", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("changes an action's level only with a reason", async () => {
    autonomy.mockResolvedValue({ data: SETTINGS });
    setLevel.mockResolvedValue({ data: SETTINGS });
    renderPage();
    const row = await waitFor(() => screen.getByTestId("autonomy-row-sequence.enroll"));
    fireEvent.change(within(row).getByLabelText("Autonomy level"), { target: { value: "3" } });
    const save = within(row).getByRole("button", { name: "Save" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(row).getByPlaceholderText(/Why is this changing/), { target: { value: "Needs a person to approve each one" } });
    fireEvent.click(save);
    await waitFor(() =>
      expect(setLevel).toHaveBeenCalledWith(
        expect.objectContaining({ actionKey: "sequence.enroll", level: 3, reason: "Needs a person to approve each one", dailyCap: null })
      )
    );
  });

  it("turns the kill switch on with a reason", async () => {
    autonomy.mockResolvedValue({ data: SETTINGS });
    setKillSwitch.mockResolvedValue({ data: { ...SETTINGS, killSwitch: true } });
    renderPage();
    await waitFor(() => screen.getByRole("button", { name: "Stop all unattended actions" }));
    fireEvent.change(screen.getByPlaceholderText(/Reason \(required/), { target: { value: "Incident in progress" } });
    fireEvent.click(screen.getByRole("button", { name: "Stop all unattended actions" }));
    await waitFor(() => expect(setKillSwitch).toHaveBeenCalledWith(true, "Incident in progress"));
  });
});
