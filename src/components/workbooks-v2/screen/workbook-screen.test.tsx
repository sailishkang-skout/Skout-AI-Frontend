import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { RUN_ACCESS_MESSAGE } from "@/lib/workbook-permissions";
import type { SheetProps } from "../sheet-types";
import { IMPORT_POLL_MS } from "./import-activity";
import { WorkbookScreen } from "./workbook-screen";

/** One workbook's page with its real parts: grid, "Add rows" and the imports, against a stand-in for the API. */
let permissions: string[] = [];
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ permissions: new Set(permissions), hasPermission: (k: string) => permissions.includes(k), isLoading: false }) }));
const api = vi.fn();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => api, useApiFetchBlob: () => vi.fn(), useAuthReady: () => true }));
let crm = true;
vi.mock("@/lib/access", async (original) => ({ ...(await original<typeof import("@/lib/access")>()), useFeatureOn: () => crm }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
const sheet = vi.hoisted(() => ({ props: null as unknown as SheetProps }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeSheet(props: SheetProps) {
      sheet.props = props;
      return <div tabIndex={0} data-testid="sheet" />;
    },
}));

const W = "/api/v1/workbooks-v2/w1";
const columns = [
  { id: "n", name: "Name", type: "input", operation: null, config: {} },
  { id: "e", name: "Email", type: "input", operation: null, config: { dataType: "email" } },
];
const posted = (path: string) => api.mock.calls.filter(([p, init]) => p === path && init?.method === "POST").map(([, init]) => JSON.parse(init.body));

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WorkbookScreen workbookId="w1" viewId={null} onViewId={() => {}} />
    </QueryClientProvider>
  );
}
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const addFrom = async (source: string) => {
  await click(/^Add rows/);
  await click(source);
};

describe("Workbook page", () => {
  beforeEach(() => {
    permissions = ["enrichment:read", "enrichment:capture"];
    crm = true;
    api.mockReset();
    window.localStorage.setItem("skout.workbooks_v2.tour", "completed");
    api.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (path === W) return { data: { id: "w1", name: "Leads", columns } };
      if (path === `${W}/views` || path === `${W}/imports` || path === `${W}/sheet-sources` || path === "/api/v1/lists") return { data: [] };
      if (path.startsWith(`${W}/rows?`)) return { data: [], window: { total: 0, hasMore: false } };
      if (path === `${W}/webhook`) return { data: null };
      if (path === `${W}/runs`) return { data: [] };
      if (path === "/api/v1/workbooks-v2/data-sources") return { data: {} };
      if (path === `${W}/paste`) return { data: { added: 2, addedRowIds: [1, 2], updated: 0, rowCount: 2, blankRows: 0, invalid: { count: 0 }, rejected: { count: 0 }, skippedColumns: [] } };
      if (path === `${W}/rows/query`) return { data: [], window: { total: 2, hasMore: false } };
      if (init?.method) throw new Error(`Unexpected ${init.method} ${path}`);
      return { data: { columns } };
    });
  });
  afterEach(() => cleanup());

  it("opens the export a notification names while the workbook is already open, and again after it is closed", async () => {
    const base = api.getMockImplementation()!;
    api.mockImplementation(async (path: string, init?: { method?: string }) => {
      const found = path.match(/\/exports\/(x\d)$/);
      return found ? { data: { id: found[1], status: "ready", delivery: "email", rows: found[1] === "x1" ? 11_000 : 22_000, rowsDone: 0, error: null, emailed: true, createdAt: "" } } : base(path, init);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const closed = vi.fn();
    const page = (exportId: string | null) => (
      <QueryClientProvider client={client}>
        <WorkbookScreen workbookId="w1" viewId={null} onViewId={() => {}} exportId={exportId} onExportClosed={closed} />
      </QueryClientProvider>
    );
    const view = render(page(null));
    await screen.findByTestId("sheet");
    expect(screen.queryByRole("region", { name: "Your export" })).toBeNull();
    view.rerender(page("x1"));
    expect(await screen.findByText("Your export of 11,000 rows is ready.")).toBeTruthy();
    view.rerender(page("x2"));
    expect(await screen.findByText("Your export of 22,000 rows is ready.")).toBeTruthy();
    await click("Dismiss");
    expect(closed).toHaveBeenCalledTimes(1);
    view.rerender(page(null));
    expect(screen.queryByRole("region", { name: "Your export" })).toBeNull();
    view.rerender(page("x2"));
    expect(await screen.findByRole("region", { name: "Your export" })).toBeTruthy();
  });

  it("shows the workbook's name, a way back, and its grid", async () => {
    show();
    expect(await screen.findByRole("heading", { name: /Leads/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "All workbooks" }).getAttribute("href")).toBe("/enrichment/workbooks-v2");
    await screen.findByTestId("sheet");
    expect(screen.getByText(RUN_ACCESS_MESSAGE)).toBeTruthy();
  });

  it("offers every source, and says which aren't available", async () => {
    show();
    await screen.findByTestId("sheet");
    await click(/^Add rows/);
    const menu = screen.getByRole("group", { name: "Add rows from" });
    for (const name of ["CSV file", "Lists and smart lists", "Paste or type", "HubSpot contacts or companies", "Apollo saved contacts", "Google Sheets", "Inbound webhook"]) {
      expect(within(menu).getByRole("button", { name })).toBeTruthy();
    }
    for (const name of ["Salesforce (not available yet)", "Pipedrive (not available yet)"]) expect((within(menu).getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(menu).getByRole("link", { name: "People from Prospect Search" }).getAttribute("href")).toBe("/prospects/search");
    expect(menu.textContent).toContain("runs no enrichment, AI or action column");
    fireEvent.keyDown(within(menu).getByRole("button", { name: "CSV file" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Add rows from" })).toBeNull();
  });

  it("leaves HubSpot out where the workspace has no CRM", async () => {
    crm = false;
    show();
    await screen.findByTestId("sheet");
    await click(/^Add rows/);
    expect(screen.queryByRole("button", { name: /HubSpot/ })).toBeNull();
  });

  it("opens each source's import for this workbook", async () => {
    show();
    await screen.findByTestId("sheet");
    await addFrom("CSV file");
    expect(await screen.findByText("Choose a CSV file")).toBeTruthy();
    await addFrom("Lists and smart lists");
    expect((await screen.findByRole("dialog")).textContent).toContain("Add rows to “Leads”");
    expect(screen.queryByText("Choose a CSV file")).toBeNull();
    await click("Close");
    await addFrom("Inbound webhook");
    await waitFor(() => expect(api.mock.calls.some(([p]) => p === `${W}/webhook`)).toBe(true));
    // Nothing was run or sent by opening them.
    expect(api.mock.calls.filter(([, init]) => init?.method === "POST")).toEqual([]);
  });

  it("follows an import with its panel closed, and reads the rows again when it ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let status = "processing";
      const base = api.getMockImplementation()!;
      api.mockImplementation(async (path: string, init?: { method?: string }) =>
        path === `${W}/imports` ? { data: [{ id: "i1", sourceType: "list", sourceName: "Targets", fileName: "", status, progress: 40 }] } : base(path, init)
      );
      show();
      expect((await screen.findByRole("status", { name: "Rows being added" })).textContent).toContain("List: Targets · 40%");
      const reads = () => api.mock.calls.filter(([p]) => String(p).startsWith(`${W}/rows?`)).length;
      const before = reads();
      status = "completed";
      await act(async () => void (await vi.advanceTimersByTimeAsync(IMPORT_POLL_MS + 100)));
      await waitFor(() => expect(screen.queryByRole("status", { name: "Rows being added" })).toBeNull());
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
    } finally {
      vi.useRealTimers();
    }
  });

  it("adds pasted rows from the menu, as new rows, through the paste API", async () => {
    show();
    await screen.findByTestId("sheet");
    await addFrom("Paste or type");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/^Rows/), { target: { value: "Ann\tann@x.com\textra" } });
    expect(dialog.getByRole("alert").textContent).toContain("only 2 can be filled");
    fireEvent.change(dialog.getByLabelText(/^Rows/), { target: { value: "Ann\tann@x.com\nBo" } });
    await act(async () => void fireEvent.click(dialog.getByRole("button", { name: "Add rows" })));
    await waitFor(() => expect(posted(`${W}/paste`)).toEqual([{ columnIds: ["n", "e"], values: [["Ann", "ann@x.com"], ["Bo", ""]] }]));
    expect(api.mock.calls.some(([p, init]) => init?.method && /\/runs|\/ai-test/.test(String(p)))).toBe(false);
  });

  it("shows a viewer the workbook with no way to add rows or columns", async () => {
    permissions = ["enrichment:read"];
    show();
    await screen.findByText("This workbook has no rows yet.");
    expect(screen.queryByRole("button", { name: /^Add rows/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add column" })).toBeNull();
    await click("Inbound webhook");
    expect(await screen.findByText(/No webhook has been set up/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create webhook" })).toBeNull();
  });

  it("says when the workbook isn't this workspace's, and asks for nothing more", async () => {
    api.mockImplementation(async () => {
      throw new ApiError("Not found", 404);
    });
    show();
    expect((await screen.findByRole("alert", {}, { timeout: 5_000 })).textContent).toContain("isn’t here");
    expect(api.mock.calls.every(([p]) => p === W)).toBe(true);
  });
});
