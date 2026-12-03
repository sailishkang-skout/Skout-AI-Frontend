import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TodayPage from "./page";

const attention = vi.fn();
const resolve = vi.fn();
vi.mock("@/lib/proactive", async () => {
  const actual = await vi.importActual<typeof import("@/lib/proactive")>("@/lib/proactive");
  return { ...actual, useProactiveApi: () => ({ attention, resolve }) };
});
vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>("@/lib/api-client");
  return { ...actual, useAuthReady: () => true };
});

const ITEM = {
  id: "11111111-1111-4111-8111-111111111111",
  entityType: "contact",
  entityId: "22222222-2222-4222-8222-222222222222",
  title: "Ada Lovelace asked for a meeting",
  reasonCode: "meeting_requested",
  detail: {},
  score: 95,
  assignedToMe: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <TodayPage />
    </QueryClientProvider>
  );
}

describe("Today (attention queue)", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("lists items with a link to the record and resolves them", async () => {
    attention.mockResolvedValue({ data: [ITEM] });
    resolve.mockResolvedValue({ data: ITEM });
    renderPage();
    const link = await waitFor(() => screen.getByRole("link", { name: ITEM.title }));
    expect(link.getAttribute("href")).toBe(`/crm/360?mode=person&id=${ITEM.entityId}`);
    expect(screen.getByText("Meeting request")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith(ITEM.id, "dismiss"));
  });

  it("says so when nothing needs attention", async () => {
    attention.mockResolvedValue({ data: [] });
    renderPage();
    await waitFor(() => screen.getByText("Nothing needs you right now."));
  });
});
