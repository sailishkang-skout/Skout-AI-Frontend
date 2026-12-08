import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import TeamPage from "./page";

const fetchApi = vi.fn();
vi.mock("@/components/guides/guide-link", () => ({ GuideLink: () => null }));
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useApiFetch: () => fetchApi, useAuthReady: () => true };
});

const MEMBERS = [
  { userId: "u-owner", email: "owner@x.com", fullName: "Olivia Owner", role: "owner", status: "active" },
  { userId: "u-admin", email: "admin@x.com", fullName: "Adam Admin", role: "admin", status: "active" },
  { userId: "u-member", email: "mem@x.com", fullName: "Mia Member", role: "member", status: "active" },
];
const DEACTIVATED = { userId: "u-off", email: "off@x.com", fullName: "Dana Deactivated", role: "member", status: "deactivated" };

function setup(myRole: string, transferError?: string, members: unknown[] = MEMBERS) {
  fetchApi.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === "/api/v1/me") return { role: myRole };
    if (path === "/api/v1/team/members") return { data: members };
    if (path === "/api/v1/team/invites" && !init?.method) return { data: [] };
    if (path === "/api/v1/team/transfer-ownership") {
      if (transferError) throw new Error(transferError);
      return { data: { ok: true } };
    }
    return undefined;
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(
    <QueryClientProvider client={qc}>
      <ConfirmProvider>
        <TeamPage />
      </ConfirmProvider>
    </QueryClientProvider>
  );
  return { invalidate };
}

describe("Transfer ownership", () => {
  beforeEach(() => fetchApi.mockReset());
  afterEach(cleanup);

  it("shows Make owner to the owner on every row except their own", async () => {
    setup("owner");
    await waitFor(() => screen.getByText("Mia Member"));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Make .* owner/ })).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Make Adam Admin owner" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Make Olivia Owner owner" })).toBeNull();
  });

  it("hides Make owner on a deactivated member", async () => {
    setup("owner", undefined, [...MEMBERS, DEACTIVATED]);
    await waitFor(() => screen.getByText("Dana Deactivated"));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Make .* owner/ })).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Make Dana Deactivated owner" })).toBeNull();
  });

  it("hides Make owner from admins", async () => {
    setup("admin");
    await waitFor(() => screen.getByText("Mia Member"));
    await waitFor(() => screen.getByRole("button", { name: "Remove Mia Member" }));
    expect(screen.queryByRole("button", { name: /Make .* owner/ })).toBeNull();
  });

  it("confirms, then posts the row's user id and refreshes", async () => {
    const { invalidate } = setup("owner");
    await waitFor(() => screen.getByRole("button", { name: "Make Mia Member owner" }));
    fireEvent.click(screen.getByRole("button", { name: "Make Mia Member owner" }));
    await waitFor(() => screen.getByText("Mia Member becomes the owner. You become an admin."));
    expect(fetchApi).not.toHaveBeenCalledWith("/api/v1/team/transfer-ownership", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Make owner" }));
    await waitFor(() =>
      expect(fetchApi).toHaveBeenCalledWith("/api/v1/team/transfer-ownership", {
        method: "POST",
        body: JSON.stringify({ toUserId: "u-member" }),
      })
    );
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me"] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["team"] });
  });

  it("does not post when cancelled", async () => {
    setup("owner");
    await waitFor(() => screen.getByRole("button", { name: "Make Mia Member owner" }));
    fireEvent.click(screen.getByRole("button", { name: "Make Mia Member owner" }));
    await waitFor(() => screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(fetchApi).not.toHaveBeenCalledWith("/api/v1/team/transfer-ownership", expect.anything());
  });

  it("shows the API error", async () => {
    setup("owner", "Target is not a member");
    await waitFor(() => screen.getByRole("button", { name: "Make Mia Member owner" }));
    fireEvent.click(screen.getByRole("button", { name: "Make Mia Member owner" }));
    await waitFor(() => screen.getByRole("button", { name: "Make owner" }));
    fireEvent.click(screen.getByRole("button", { name: "Make owner" }));
    await waitFor(() => screen.getByText("Target is not a member"));
  });
});
