import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { AccountDeletionState } from "@/lib/account-deletion";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace, push: vi.fn() }) }));

const api = vi.hoisted(() => ({ get: vi.fn(), request: vi.fn(), cancel: vi.fn() }));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  useAuthReady: () => true,
  useApiFetch: () => async (path: string, init?: { method?: string; body?: string }) => {
    if (path.endsWith("/cancel")) return api.cancel();
    if (init?.method === "POST") return api.request(JSON.parse(init.body ?? "{}"));
    return api.get();
  },
}));

const signOut = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth")>()),
  useAuthAdapter: () => ({ useSignOut: () => signOut }),
}));

import { DeleteAccountSection } from "./delete-account-section";

const immediate: AccountDeletionState = { mode: "immediate", ownedWorkspaces: [], openRequest: null };
const owner: AccountDeletionState = {
  mode: "owner_review",
  ownedWorkspaces: [{ workspaceId: "w1", name: "Acme Sales", memberCount: 3 }],
  openRequest: null,
};

function renderSection(state: AccountDeletionState) {
  api.get.mockResolvedValue({ data: state });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DeleteAccountSection />
    </QueryClientProvider>
  );
}

describe("DeleteAccountSection", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("immediate: enables Delete only for exactly DELETE, then signs out and goes to sign-in", async () => {
    api.request.mockResolvedValue({ data: { status: "completed" } });
    renderSection(immediate);
    expect(await screen.findByText(/deleted right away/)).toBeTruthy();
    const button = screen.getByRole("button", { name: "Delete my account" }) as HTMLButtonElement;
    const input = screen.getByLabelText(/Type DELETE to confirm/);
    expect(button.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "delete" } });
    expect(button.disabled).toBe(true);
    fireEvent.change(input, { target: { value: "DELETE" } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(api.request).toHaveBeenCalledWith({ confirm: "DELETE" });
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/sign-in"));
  });

  it("owner: lists owned workspaces and sends a request without signing out", async () => {
    api.request.mockResolvedValue({ data: { status: "pending_review", id: "r1" } });
    renderSection(owner);
    expect(await screen.findByText(/Skout will review this request/)).toBeTruthy();
    expect(screen.getByText("Acme Sales")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Send request" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/), { target: { value: "DELETE" } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(api.request).toHaveBeenCalledWith({ confirm: "DELETE" }));
    expect(signOut).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it.each(["pending_review", "needs_review"] as const)("%s: shows waiting and cancels", async (status) => {
    api.cancel.mockResolvedValue({});
    renderSection({ ...owner, openRequest: { id: "r1", status, executeAfter: null } });
    expect(await screen.findByText("Waiting for Skout review")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel deletion request" }));
    await waitFor(() => expect(api.cancel).toHaveBeenCalled());
  });

  it("approved: shows the deletion date and cancels", async () => {
    api.cancel.mockResolvedValue({});
    renderSection({ ...owner, openRequest: { id: "r1", status: "approved", executeAfter: "2026-12-22T00:00:00Z" } });
    const date = new Date("2026-12-22T00:00:00Z").toLocaleDateString();
    expect(await screen.findByText(`Your account will be deleted on or after ${date}`)).toBeTruthy();
    expect(
      screen.getByText("Ownership of your workspaces has already moved to a teammate; cancelling won't move it back.")
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel deletion request" }));
    await waitFor(() => expect(api.cancel).toHaveBeenCalled());
  });

  it("shows API errors", async () => {
    api.request.mockRejectedValue(new ApiError("Nope, try later", 500, {}));
    renderSection(immediate);
    fireEvent.change(await screen.findByLabelText(/Type DELETE to confirm/), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    expect(await screen.findByText(/Nope, try later/)).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("sends a trimmed reason only when one is typed", async () => {
    api.request.mockResolvedValue({ data: { status: "pending_review", id: "r1" } });
    renderSection(owner);
    fireEvent.change(await screen.findByLabelText(/Why are you leaving/), { target: { value: "  too pricey  " } });
    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Send request" }));
    await waitFor(() => expect(api.request).toHaveBeenCalledWith({ confirm: "DELETE", reason: "too pricey" }));
  });

  it("does not refetch the status after a completed deletion", async () => {
    api.request.mockResolvedValue({ data: { status: "completed" } });
    renderSection(immediate);
    fireEvent.change(await screen.findByLabelText(/Type DELETE to confirm/), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/sign-in"));
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it("refreshes the status when cancel fails with 404", async () => {
    api.cancel.mockRejectedValue(new ApiError("gone", 404, {}));
    renderSection({ ...owner, openRequest: { id: "r1", status: "pending_review", executeAfter: null } });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel deletion request" }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it("ignores a second submit while the request is pending", async () => {
    api.request.mockReturnValue(new Promise(() => {}));
    renderSection(owner);
    const input = await screen.findByLabelText(/Type DELETE to confirm/);
    fireEvent.change(input, { target: { value: "DELETE" } });
    const form = input.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(1));
  });
});
