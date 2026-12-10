import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { RUN_ACCESS_MESSAGE } from "@/lib/workbook-permissions";
import WorkbooksV2Page from "./page";

/** The list page with its real parts, against a stand-in for the API. */
let permissions = ["enrichment:read", "enrichment:capture", "enrichment.run"];
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ permissions: new Set(permissions), hasPermission: (k: string) => permissions.includes(k), isLoading: false }) }));
const api = vi.fn();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => api, useApiFetchBlob: () => vi.fn(), useAuthReady: () => true }));
const router = { push: vi.fn(), replace: vi.fn() };
let search = "";
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(search) }));

const ID = "11111111-2222-3333-4444-555555555555";
const workbook = (over: Record<string, unknown> = {}) => ({
  id: ID,
  name: "Leads",
  rowCount: 12_000,
  rowLimit: 100_000,
  columnCount: 4,
  lastRun: { id: "r1", columnId: "c", status: "completed", createdAt: "2026-11-30T10:00:00Z", startedAt: null, finishedAt: "2026-11-30T10:05:00Z" },
  createdBy: { id: "u", name: "Asha", email: "asha@example.com" },
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-30T10:05:00Z",
  ...over,
});
const page = (data: unknown[], total = data.length) => ({ data, total, page: 1, pageSize: 25 });
/** Answers by "METHOD path"; anything else is a failure of the test. */
let routes: Record<string, (body: unknown) => unknown>;
const sent = (method: string, path: string) => api.mock.calls.filter(([p, init]) => p === path && (init?.method ?? "GET") === method);

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkbooksV2Page />
    </QueryClientProvider>
  );
}
const click = (name: string | RegExp, within_ = screen as Pick<typeof screen, "getByRole">) => act(async () => void fireEvent.click(within_.getByRole("button", { name })));
const dialog = () => within(screen.getByRole("dialog"));

describe("Workbooks V2 list", () => {
  beforeEach(() => {
    permissions = ["enrichment:read", "enrichment:capture", "enrichment.run"];
    search = "";
    vi.clearAllMocks();
    routes = { "GET /api/v1/workbooks-v2?page=1&pageSize=25": () => page([workbook()]) };
    api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
      const answer = routes[`${init?.method ?? "GET"} ${path}`];
      if (!answer) throw new Error(`Unexpected ${init?.method ?? "GET"} ${path}`);
      return answer(init?.body ? JSON.parse(init.body) : undefined);
    });
  });
  afterEach(() => cleanup());

  it("lists each workbook with its counts, last run, creator and last edit, linking to it", async () => {
    show();
    const row = (await screen.findByRole("link", { name: "Leads" })).closest("tr")!;
    expect(screen.getByRole("link", { name: "Leads" }).getAttribute("href")).toBe(`/enrichment/workbooks-v2/${ID}`);
    for (const words of ["12,000", "4", "Completed · Nov 30, 2026", "Asha"]) expect(row.textContent).toContain(words);
    expect(screen.queryByText(RUN_ACCESS_MESSAGE)).toBeNull();
    // No internal version or beta wording reaches the customer (the heading is simply "Workbooks").
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workbooks");
    expect(screen.queryByText("Beta")).toBeNull();
  });

  it("loads, says when there is nothing, and retries a failure", async () => {
    let fail = true;
    routes["GET /api/v1/workbooks-v2?page=1&pageSize=25"] = () => {
      if (fail) throw new ApiError("The service is unavailable.", 422);
      return page([]);
    };
    show();
    expect(screen.getByRole("status").textContent).toContain("Loading");
    const alert = await screen.findByRole("alert", {}, { timeout: 5_000 });
    expect(alert.textContent).toContain("The service is unavailable.");
    fail = false;
    await click(/try again/i, within(alert));
    expect(await screen.findByText("No workbooks yet.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New workbook" })).toBeTruthy();
  });

  it("asks the API for each page", async () => {
    routes["GET /api/v1/workbooks-v2?page=1&pageSize=25"] = () => page([workbook()], 60);
    routes["GET /api/v1/workbooks-v2?page=2&pageSize=25"] = () => page([workbook({ id: "b", name: "Second page" })], 60);
    show();
    await screen.findByText("Page 1 of 3");
    await click("Next");
    expect(await screen.findByRole("link", { name: "Second page" })).toBeTruthy();
  });

  it("creates a workbook and opens it, sending the same key again after a failure", async () => {
    let attempts = 0;
    routes["POST /api/v1/workbooks-v2"] = () => {
      if (++attempts === 1) throw new ApiError("Try again shortly.", 503);
      return { data: workbook({ id: "new" }) };
    };
    show();
    await screen.findByRole("link", { name: "Leads" });
    await click("New workbook");
    fireEvent.change(dialog().getByLabelText("Workbook name"), { target: { value: "  Accounts " } });
    await click("Create workbook");
    expect(dialog().getByRole("alert").textContent).toContain("The workbook could not be saved. Skout had a problem on its side. Try again in a moment.");
    await click("Create workbook");
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/enrichment/workbooks-v2/new"));
    const calls = sent("POST", "/api/v1/workbooks-v2");
    expect(JSON.parse(calls[1]![1].body)).toEqual({ name: "Accounts" });
    expect(calls[0]![1].headers["Idempotency-Key"]).toBe(calls[1]![1].headers["Idempotency-Key"]);
  });

  it("renames, duplicates with or without rows, and deletes", async () => {
    routes[`PATCH /api/v1/workbooks-v2/${ID}`] = () => ({ data: workbook({ name: "Renamed" }) });
    routes[`POST /api/v1/workbooks-v2/${ID}/duplicate`] = () => ({ data: workbook({ id: "copy", name: "Leads (copy)" }) });
    routes[`DELETE /api/v1/workbooks-v2/${ID}`] = () => ({ data: { id: ID, restorableUntil: "2026-12-31T00:00:00Z" } });
    show();
    await screen.findByRole("link", { name: "Leads" });

    await click("Rename Leads");
    fireEvent.change(dialog().getByLabelText("Workbook name"), { target: { value: "Renamed" } });
    await click("Rename", dialog());
    expect(JSON.parse(sent("PATCH", `/api/v1/workbooks-v2/${ID}`)[0]![1].body)).toEqual({ name: "Renamed" });

    await click("Duplicate Leads");
    await click("Duplicate", dialog());
    await click("Duplicate Leads");
    fireEvent.click(dialog().getByRole("radio", { name: "Structure and rows" }));
    await click("Duplicate", dialog());
    expect(sent("POST", `/api/v1/workbooks-v2/${ID}/duplicate`).map(([, i]) => JSON.parse(i.body))).toEqual([{ includeRows: false }, { includeRows: true }]);

    await click("Delete Leads");
    expect(screen.getByRole("dialog").textContent).toContain("restored for 30 days");
    expect(sent("DELETE", `/api/v1/workbooks-v2/${ID}`)).toHaveLength(0);
    await click("Delete workbook");
    await screen.findByText(/It can be restored from “Recently deleted”/);
  });

  it("restores a recently deleted workbook", async () => {
    routes["GET /api/v1/workbooks-v2/deleted?page=1&pageSize=25"] = () => page([workbook({ deletedAt: "2026-11-20T00:00:00Z", restorableUntil: "2026-12-20T00:00:00Z" })]);
    routes[`POST /api/v1/workbooks-v2/${ID}/restore`] = () => ({ data: workbook() });
    show();
    await screen.findByRole("link", { name: "Leads" });
    await act(async () => void fireEvent.click(screen.getByRole("tab", { name: "Recently deleted" })));
    expect(await screen.findByText(/can be restored until Dec/)).toBeTruthy();
    await click("Restore Leads");
    await waitFor(() => expect(screen.getByRole("link", { name: "Leads" }).getAttribute("href")).toBe(`/enrichment/workbooks-v2/${ID}`));
  });

  const ARCHIVE = "GET /api/v1/workbooks-v2/archive?page=1&pageSize=25";
  const archivedBook = (over: Record<string, unknown> = {}) => ({ id: "old", name: "Old outreach", fields: ["email"], runs: 2, lastRunAt: "2026-10-01T00:00:00Z", createdAt: "2026-09-01T00:00:00Z", conversion: null, ...over });
  const conversion = (over: Record<string, unknown> = {}) => ({ status: "completed", workbookId: ID, totalRows: 40, doneRows: 40, error: null, notes: [], excluded: 0, ...over });
  const toArchive = async () => {
    await screen.findByRole("link", { name: "Leads" });
    await act(async () => void fireEvent.click(screen.getByRole("tab", { name: "Archived workbooks" })));
  };

  it("opens an archived workbook to look at only", async () => {
    routes[ARCHIVE] = () => page([archivedBook()]);
    routes["GET /api/v1/workbooks/old/runs"] = () => ({ data: [{ id: "run", status: "partial", totalRows: 1, queuedAt: "2026-10-01T00:00:00Z" }], total: 1 });
    routes["GET /api/v1/workbooks/old/columns"] = () => ({ data: [{ id: "k", key: "fit", label: "Fit" }], total: 1 });
    routes["GET /api/v1/workbooks/old/runs/run/rows"] = () => ({ data: [{ prospectId: "p", fullName: "Ann", email: "ann@acme.com", columns: { fit: { status: "failed", value: null, error: "vendor-x refused" } } }], total: 1 });
    show();
    await toArchive();
    await screen.findByRole("button", { name: "Open Old outreach, read only" });
    await click("Open Old outreach, read only");
    expect(await screen.findByText("ann@acme.com")).toBeTruthy();
    // A failure's own words may name an outside service.
    expect(document.body.textContent).not.toContain("vendor-x");
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /run|resume|pause|activate|convert|delete|rename/i })).toBeNull();
    expect(api.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
  });

  it("converts an archived workbook, follows it, and links to the new one", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let state: unknown = null;
      routes[ARCHIVE] = () => page([archivedBook({ conversion: state })]);
      routes["POST /api/v1/workbooks-v2/archive/old/convert"] = () => {
        state = conversion({ status: "processing", workbookId: null, doneRows: 10 });
        return { data: state };
      };
      show();
      await toArchive();
      await screen.findByRole("button", { name: "Convert to new workbook" });
      await click("Convert to new workbook");
      expect((await screen.findByText(/Converting: 10 of 40 rows/)).textContent).toContain("close this page");
      expect(screen.queryByRole("button", { name: "Convert to new workbook" })).toBeNull();
      state = conversion({ notes: ["The email quality threshold has no equivalent."], excluded: 1 });
      await act(async () => void (await vi.advanceTimersByTimeAsync(3_100)));
      expect((await screen.findByRole("link", { name: "Open the new workbook" })).getAttribute("href")).toBe(`/enrichment/workbooks-v2/${ID}`);
      expect(document.body.textContent).toContain("1 people were left out");
      expect(document.body.textContent).toContain("quality threshold");
      expect(sent("POST", "/api/v1/workbooks-v2/archive/old/convert")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers another try after a failure, or after the new workbook is deleted, and says why a request failed", async () => {
    routes[ARCHIVE] = () => page([archivedBook({ conversion: conversion({ status: "failed", workbookId: null, error: "The conversion stopped part-way." }) }), archivedBook({ id: "two", name: "Second", conversion: conversion({ workbookId: null }) })]);
    routes["POST /api/v1/workbooks-v2/archive/old/convert"] = () => {
      throw new ApiError("Down.", 503, { code: "CONVERSION_UNAVAILABLE", message: "Workbooks can't be converted right now." });
    };
    show();
    await toArchive();
    expect(await screen.findByText("The conversion stopped part-way.")).toBeTruthy();
    expect(screen.getByText(/converted workbook was deleted/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Convert to new workbook" })).toBeTruthy();
    await click("Try converting again");
    expect(document.body.textContent).toContain("“Old outreach” could not be converted.");
  });

  it("lets a viewer open archived workbooks but not export or convert them", async () => {
    permissions = ["enrichment:read"];
    routes[ARCHIVE] = () => page([archivedBook()]);
    show();
    await toArchive();
    await screen.findByRole("button", { name: "Open Old outreach, read only" });
    expect(screen.queryByRole("button", { name: /export|convert/i })).toBeNull();
  });

  it("opens on the archive tab when linked there", async () => {
    search = "tab=archived";
    routes[ARCHIVE] = () => page([]);
    show();
    expect(await screen.findByText("There are no archived workbooks.")).toBeTruthy();
  });

  it("lets a viewer open workbooks and change nothing", async () => {
    permissions = ["enrichment:read"];
    show();
    await screen.findByRole("link", { name: "Leads" });
    expect(screen.queryByRole("button", { name: /new workbook|rename|duplicate|delete/i })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Recently deleted" })).toBeNull();
    expect(screen.getByText(RUN_ACCESS_MESSAGE)).toBeTruthy();
  });

  it("asks nothing while permissions are unknown", () => {
    permissions = [];
    show();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(api).not.toHaveBeenCalled();
  });

  it("sends a notification's link on to its workbook, and ignores anything that isn't an id", async () => {
    search = `workbook=${ID}&run=abc`;
    show();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/enrichment/workbooks-v2/${ID}`));
    cleanup();
    router.replace.mockClear();
    search = "workbook=../../settings";
    show();
    await screen.findByRole("link", { name: "Leads" });
    expect(router.replace).not.toHaveBeenCalled();
  });
});
