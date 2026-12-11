import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider } from "@/components/ui/confirm";
import TeamPage from "./page";

/** PRD WB-2: an owner or admin lets one member run workbook columns, without making them an admin. */
const fetchApi = vi.fn();
vi.mock("@/components/guides/guide-link", () => ({ GuideLink: () => null }));
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useApiFetch: () => fetchApi, useAuthReady: () => true };
});

const MEMBERS = [
  { userId: "u-owner", email: "owner@x.com", fullName: "Olivia Owner", role: "owner", status: "active", canRunEnrichment: true, canChangeRunEnrichment: false },
  { userId: "u-admin", email: "admin@x.com", fullName: "Adam Admin", role: "admin", status: "active", canRunEnrichment: true, canChangeRunEnrichment: false },
  { userId: "u-member", email: "mem@x.com", fullName: "Mia Member", role: "member", status: "active", canRunEnrichment: false, canChangeRunEnrichment: true },
];
const sent: Array<{ path: string; body: unknown; method?: string }> = [];

function setup(myRole: string, members: unknown[] = MEMBERS, fail?: string) {
  fetchApi.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === "/api/v1/me") return { role: myRole };
    if (path === "/api/v1/team/members") return { data: members };
    if (path === "/api/v1/team/invites" && !init?.method) return { data: [] };
    if (path.endsWith("/enrichment-run")) {
      sent.push({ path, method: init?.method, body: JSON.parse(init!.body!) });
      if (fail) throw new Error(fail);
      return { data: { userId: "u-member", canRunEnrichment: true } };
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

const toggle = (name: string) => screen.queryByRole("checkbox", { name: `Let ${name} run enrichment` });

describe("Letting a member run enrichment", () => {
  beforeEach(() => {
    fetchApi.mockReset();
    sent.length = 0;
  });
  afterEach(cleanup);

  it("is offered on a member's row only, never on an owner's or an admin's", async () => {
    setup("owner");
    await screen.findByText("Mia Member");
    expect(toggle("Mia Member")).toBeTruthy();
    // They already run through their own role, so there is nothing here to switch.
    expect(toggle("Olivia Owner")).toBeNull();
    expect(toggle("Adam Admin")).toBeNull();
  });

  it("switches it on and asks the list again", async () => {
    const { invalidate } = setup("owner");
    await screen.findByText("Mia Member");
    expect((toggle("Mia Member") as HTMLInputElement).checked).toBe(false);
    fireEvent.click(toggle("Mia Member")!);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ path: "/api/v1/team/members/u-member/enrichment-run", method: "PUT", body: { allowed: true } });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["team", "members"] }));
  });

  it("switches it off again", async () => {
    setup("owner", MEMBERS.map((m) => (m.userId === "u-member" ? { ...m, canRunEnrichment: true } : m)));
    await screen.findByText("Mia Member");
    expect((toggle("Mia Member") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(toggle("Mia Member")!);
    await waitFor(() => expect(sent[0]).toMatchObject({ body: { allowed: false } }));
  });

  it("an admin may switch it; a member sees no switch at all", async () => {
    setup("admin");
    await screen.findByText("Mia Member");
    expect(toggle("Mia Member")).toBeTruthy();
    cleanup();
    sent.length = 0;
    setup("member");
    await screen.findByText("Mia Member");
    expect(toggle("Mia Member")).toBeNull();
  });

  it("asks the list again when the change fails, so the switch shows what the server has", async () => {
    const { invalidate } = setup("owner", MEMBERS, "Nope");
    await screen.findByText("Mia Member");
    fireEvent.click(toggle("Mia Member")!);
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["team", "members"] }));
    expect((toggle("Mia Member") as HTMLInputElement).checked).toBe(false);
  });
});
