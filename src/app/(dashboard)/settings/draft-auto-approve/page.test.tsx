import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import DraftAutoApprovePage from "./page";

const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), role: "owner" }));
vi.mock("@/lib/draft-auto-approve", () => ({ useDraftAutoApproveApi: () => ({ get: api.get, update: api.update }) }));
vi.mock("@/lib/enrichment", () => ({ useEnrichmentApi: () => ({ listLists: async () => ({ data: [{ id: "l1", name: "Key accounts" }] }) }) }));
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ role: api.role, canDelete: api.role !== "member" }) }));

const saved = (over = {}) => ({ data: { workspaceId: "w", enabled: false, minIcpScore: null, minConfidence: null, alwaysReviewListIds: [], updatedBy: null, updatedAt: null, ...over } });

async function open(settings = saved()) {
  api.get.mockResolvedValue(settings);
  api.update.mockImplementation(async (input) => ({ data: { ...settings.data, ...input } }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ConfirmProvider>
        <DraftAutoApprovePage />
      </ConfirmProvider>
    </QueryClientProvider>
  );
  return screen.findByRole("switch", { name: "Auto-approve" });
}
const save = () => screen.getByRole("button", { name: "Save settings" }) as HTMLButtonElement;
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  api.role = "owner";
});

describe("auto-approve settings", () => {
  it("asks before turning on, says what will happen, and saves what was shown", async () => {
    const toggle = await open();
    expect(save().disabled).toBe(true);
    fireEvent.click(toggle);
    expect(screen.getAllByText("Needed to turn auto-approve on.")).toHaveLength(2);
    expect(save().disabled).toBe(true);
    type(/Minimum ICP score/, "80");
    type(/Minimum draft confidence/, "75");
    fireEvent.click(screen.getByLabelText("Key accounts"));
    expect(screen.getByTestId("auto-approve-summary").textContent).toMatch(/ICP score is 80 or higher.*confidence is 75% or higher.*the list you always review/);
    fireEvent.click(save());
    expect(api.update).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(api.update).toHaveBeenCalledWith({ enabled: true, minIcpScore: 80, minConfidence: 0.75, alwaysReviewListIds: ["l1"] }));
    await waitFor(() => expect(screen.queryByText("You have unsaved changes.")).toBeNull());
  });

  it.each(["101", "-1", "7.5"])("refuses %s as a score", async (value) => {
    await open();
    type(/Minimum ICP score/, value);
    expect(screen.getByText("Enter a whole number from 0 to 100.")).toBeTruthy();
    expect(save().disabled).toBe(true);
  });

  it("turns off without asking, and can discard changes", async () => {
    const toggle = await open(saved({ enabled: true, minIcpScore: 80, minConfidence: 0.75 }));
    fireEvent.click(toggle);
    expect(screen.getByText("You have unsaved changes.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    fireEvent.click(save());
    await waitFor(() => expect(api.update).toHaveBeenCalledWith(expect.objectContaining({ enabled: false })));
  });

  it("is read-only for members", async () => {
    api.role = "member";
    const toggle = (await open()) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect((screen.getByLabelText(/Minimum ICP score/) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Only workspace owners and admins/)).toBeTruthy();
  });
});
