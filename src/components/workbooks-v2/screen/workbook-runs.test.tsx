import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SheetProps } from "../sheet-types";
import { answerWith, fakeApi, newClient, sent, type Routes } from "../test-api";
import { WorkbookScreen } from "./workbook-screen";

/** Running, inspecting and exporting from the workbook page, with its real parts against a stand-in for the API. */
let permissions: string[] = [];
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ permissions: new Set(permissions), hasPermission: (k: string) => permissions.includes(k), isLoading: false }) }));
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useApiFetchBlob: () => vi.fn(), useAuthReady: () => true }));
vi.mock("@/lib/access", async (original) => ({ ...(await original<typeof import("@/lib/access")>()), useFeatureOn: () => false }));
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
  { id: "e", name: "Work email", type: "enrichment", operation: "find_email", config: { inputs: { linkedinUrl: { columnId: "n" } } } },
];
const cell = (value: unknown, state = "found") => ({ value, state, foundVia: "skout", verification: null, creditsCharged: 0, updatedAt: "2026-12-01T10:00:00Z" });
let rows: Array<Record<string, unknown>>;
let runs: Array<Record<string, unknown>>;
let routes: Routes;
const preview = { columnId: "e", scope: "all", rows: { selected: 2, toRun: 2, waiting: 0, fromCache: 0, rerun: 0, skipped: { missingInput: 0, condition: 0, suppressed: 0, maxCredits: 0, alreadyFilled: 0, ineligible: 0 } }, missingInputs: [], dataCredits: { max: 4, typical: null, available: 100 }, aiActions: { expected: 0, available: 0, premium: { expected: 0, available: 0 } }, requiresConfirmation: false, sourcesAvailable: true, previewToken: "a".repeat(64) };

function show(props: { runId?: string } = {}) {
  render(
    <QueryClientProvider client={newClient()}>
      <WorkbookScreen workbookId="w1" viewId={null} onViewId={() => {}} {...props} />
    </QueryClientProvider>
  );
}
const ready = async () => {
  await screen.findByTestId("sheet");
  await waitFor(() => expect(sheet.props.cell(0, 0).loading).toBeFalsy());
};
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const select = (col: number, row: number) => act(() => sheet.props.onSelection({ col, row, ranges: [{ x: col, y: row, width: 1, height: 1 }] }));

describe("Workbook page: runs, results and export", () => {
  beforeEach(() => {
    permissions = ["enrichment:read", "enrichment:capture", "enrichment.run"];
    vi.clearAllMocks();
    window.localStorage.setItem("skout.workbooks_v2.tour", "completed");
    rows = [
      { id: 11, source: { type: "csv" }, cells: { n: cell("Ann"), e: cell("ann@acme.com") } },
      { id: 12, source: { type: "csv" }, cells: { n: cell("Bo"), e: { ...cell(null, "error"), errorCode: "provider_error" } } },
    ];
    runs = [];
    routes = {
      [`GET ${W}`]: () => ({ data: { id: "w1", name: "Leads", columns } }),
      [`GET ${W}/columns`]: () => ({ data: { columns } }),
      [`GET ${W}/views`]: () => ({ data: [] }),
      [`GET ${W}/imports`]: () => ({ data: [] }),
      [`GET ${W}/runs`]: () => ({ data: runs }),
      "GET /api/v1/workbooks-v2/data-sources": () => ({ data: {} }),
      [`GET ${W}/rows?offset=0&limit=100`]: () => ({ data: rows, window: { total: rows.length, hasMore: false } }),
      [`POST ${W}/runs/preview`]: () => ({ data: preview }),
      [`POST ${W}/runs`]: () => {
        runs = [{ id: "r1", columnId: "e", status: "running", rows: 2, counts: { queued: 1, running: 1, found: 1, notFound: 0, skipped: 0, error: 0, cancelled: 0 }, creditsUsed: 2, maxCredits: 4, createdAt: "2026-12-01T10:00:00Z", startedAt: null }];
        return { data: runs[0] };
      },
    };
    answerWith(routes);
  });
  afterEach(() => cleanup());

  it("shows each result cell's state, and runs nothing by itself", async () => {
    show();
    await ready();
    expect([sheet.props.cell(1, 0).text, sheet.props.cell(1, 1).text, sheet.props.cell(1, 1).tone, sheet.props.cell(1, 0).editable]).toEqual(["ann@acme.com", "Error", "invalid", false]);
    expect(fakeApi.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("runs from the toolbar through the preview, then shows progress in the panel and the column heading", async () => {
    show();
    await ready();
    await click(/^Run$/);
    await click("All rows");
    await screen.findByLabelText("Rows");
    await click("Start run");
    expect(sent("POST", `${W}/runs`)).toEqual([{ columnId: "e", scope: "all", previewToken: "a".repeat(64) }]);
    expect((await screen.findByRole("listitem", { name: "Work email run" })).textContent).toContain("1 of 2 rows processed");
    await waitFor(() => expect(sheet.props.columns[1]!.title).toBe("Work email · running 50%"));
    expect(screen.getByRole("button", { name: "Runs (1 running)" })).toBeTruthy();
  });

  it("opens run choices from a column's heading, and runs the ticked rows by id", async () => {
    show();
    await ready();
    act(() => sheet.props.onSelectedRows!([1]));
    await act(async () => sheet.props.onHeaderMenu!(1));
    const menu = within(screen.getByRole("dialog"));
    expect(menu.getByRole("button", { name: "Column settings" })).toBeTruthy();
    await act(async () => void fireEvent.click(menu.getByRole("button", { name: "Run selected rows (1)" })));
    await screen.findByLabelText("Rows");
    expect(sent("POST", `${W}/runs/preview`)).toEqual([{ columnId: "e", scope: "selected", rowIds: [12] }]);
  });

  it("opens the columns panel for an input column, and from a result column's menu", async () => {
    show();
    await ready();
    await act(async () => sheet.props.onHeaderMenu!(0));
    expect(screen.getByRole("group", { name: "Columns" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => sheet.props.onHeaderMenu!(1));
    await click("Rename, move or hide");
    expect(screen.getByRole("group", { name: "Columns" })).toBeTruthy();
  });

  it("shows a result cell's details beside the grid, and retries that row through the preview", async () => {
    show();
    await ready();
    select(0, 1);
    expect(screen.queryByRole("complementary", { name: "Cell details" })).toBeNull();
    await click("Cell details");
    expect(screen.getByRole("complementary", { name: "Cell details" }).textContent).toContain("Bo");
    select(1, 1);
    const panel = screen.getByRole("complementary", { name: "Cell details" });
    expect(panel.textContent).toContain("The data source couldn’t answer.");
    expect(screen.getByTestId("sheet")).toBeTruthy();
    await click("Retry this row");
    await screen.findByLabelText("Rows");
    expect(sent("POST", `${W}/runs/preview`)).toEqual([{ columnId: "e", scope: "selected", rowIds: [12] }]);
    expect(sent("POST", `${W}/runs`)).toEqual([]);
  });

  it("opens the runs panel from a notification's link", async () => {
    show({ runId: "r1" });
    expect(await screen.findByText("Nothing has been run in this workbook yet.")).toBeTruthy();
  });

  it("offers no way to run to someone who may not, but shows runs and export", async () => {
    permissions = ["enrichment:read", "enrichment:capture"];
    show();
    await ready();
    expect(screen.queryByRole("button", { name: /^Run$/ })).toBeNull();
    expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false);
    select(1, 1);
    expect(screen.queryByRole("button", { name: "Retry this row" })).toBeNull();
    await act(async () => sheet.props.onHeaderMenu!(1));
    expect(screen.getByRole("dialog").textContent).toContain("Running columns is for workspace owners and admins.");
  });

  it("opens export with what is ticked", async () => {
    show();
    await ready();
    act(() => sheet.props.onSelectedRows!([0]));
    await click("Export");
    expect((screen.getByRole("radio", { name: "Selected rows (1)" }) as HTMLInputElement).checked).toBe(true);
  });

  it("guides an empty workbook to its first rows, and a first visit through the four steps", async () => {
    window.localStorage.clear();
    rows = [];
    show();
    expect(await screen.findByRole("region", { name: "Add your first rows" })).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Workbook guide" }).textContent).toContain("1. Add rows");
    for (const marker of ["add-rows", "add-column", "run", "export"]) expect(document.querySelector(`[data-tour="${marker}"]`)).toBeTruthy();
    await click("Paste rows");
    expect(screen.getByRole("dialog", { name: "Paste or type rows" })).toBeTruthy();
  });
});
