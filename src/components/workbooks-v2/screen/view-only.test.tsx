import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SMALL_SCREEN_EDITING } from "@/lib/workbook-access";
import { RUN_ACCESS_MESSAGE } from "@/lib/workbook-permissions";
import WorkbooksV2Page from "@/app/(dashboard)/enrichment/workbooks-v2/page";
import type { SheetProps } from "../sheet-types";
import { WorkbookScreen } from "./workbook-screen";

/**
 * WB2-081 (Workbooks PRD UX-6): below 1280px workbooks are view-only. Everything that would change something is gone or
 * does nothing, however it is reached; looking and moving around still work; and widening the window brings editing
 * back without a reload.
 */
let permissions: string[] = [];
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ permissions: new Set(permissions), hasPermission: (k: string) => permissions.includes(k), isLoading: false }) }));
const api = vi.fn();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => api, useApiFetchBlob: () => vi.fn(), useAuthReady: () => true }));
vi.mock("@/lib/access", async (original) => ({ ...(await original<typeof import("@/lib/access")>()), useFeatureOn: () => true }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
const sheet = vi.hoisted(() => ({ props: null as unknown as SheetProps }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeSheet(props: SheetProps) {
      sheet.props = props;
      return <div tabIndex={0} data-testid="sheet" />;
    },
}));

/** The browser's width, as the media query reports it, changeable while the page is up. */
let narrow = true;
const listeners = new Set<() => void>();
const resize = (next: boolean) =>
  act(async () => {
    narrow = next;
    listeners.forEach((changed) => changed());
  });

const W = "/api/v1/workbooks-v2/w1";
const columns = [
  { id: "n", name: "Name", type: "input", operation: null, config: {} },
  { id: "e", name: "Work email", type: "enrichment", operation: "find_email", config: {} },
];
const row = { id: 7, position: 0, source: { type: "manual" }, suppressed: false, cells: { n: { value: "Ada", state: "found" }, e: { state: "error", errorCode: "provider_error" } } };
/** Requests that change something: every method but GET, except the two reads that are sent as POST. */
const writes = () => api.mock.calls.filter(([path, init]) => init?.method && init.method !== "GET" && !/\/rows\/query$/.test(path)).map(([path, init]) => `${init.method} ${path}`);

function page(children: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>);
}
const open = async () => {
  page(<WorkbookScreen workbookId="w1" viewId={null} onViewId={() => {}} />);
  await screen.findByTestId("sheet");
};
const has = (name: string | RegExp) => screen.queryByRole("button", { name }) !== null;
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const WRITE_BUTTONS = [/^Add rows/, /^Add column/, /^Run$/, /^Undo/];
const paste = (text: string) =>
  act(async () => {
    const target = screen.getByTestId("sheet");
    target.focus();
    const event = new Event("paste", { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
    event.clipboardData = { getData: () => text };
    target.dispatchEvent(event);
  });

beforeEach(() => {
  permissions = ["enrichment:read", "enrichment:capture", "enrichment.run"];
  narrow = true;
  listeners.clear();
  window.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return narrow;
    },
    addEventListener: (_: string, changed: () => void) => void listeners.add(changed),
    removeEventListener: (_: string, changed: () => void) => void listeners.delete(changed),
  })) as never;
  window.localStorage.setItem("skout.workbooks_v2.tour", "completed");
  api.mockReset();
  api.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === W) return { data: { id: "w1", name: "Leads", columns } };
    if (path === `${W}/columns`) return { data: columns };
    if (path === `${W}/views` || path === `${W}/imports` || path === `${W}/sheet-sources`) return { data: [] };
    if (path.startsWith(`${W}/rows?`) || path === `${W}/rows/query`) return { data: [row], window: { total: 1, matched: 1, hasMore: false } };
    if (path === `${W}/runs`) return { data: [{ id: "r1", columnId: "e", scope: "all", status: "paused", pauseReason: "Paused by you.", rows: 1, counts: { queued: 1, running: 0, found: 0, notFound: 0, skipped: 0, error: 0, cancelled: 0 }, maxCredits: 1, creditsUsed: 0, aiActionsUsed: 0, createdAt: "2026-12-01T00:00:00Z", startedAt: null, finishedAt: null }] };
    if (path === "/api/v1/workbooks-v2/data-sources") return { data: {} };
    if (path.startsWith("/api/v1/workbooks-v2?")) return { data: [{ id: "w1", name: "Leads", rowCount: 1, columnCount: 2, createdBy: null, updatedAt: "2026-12-01T00:00:00Z", createdAt: "2026-12-01T00:00:00Z", lastRun: null }], total: 1, page: 1, pageSize: 25 };
    if (path.startsWith("/api/v1/workbooks-v2/deleted")) return { data: [{ id: "d1", name: "Old leads", rowCount: 3, columnCount: 1, deletedAt: "2026-12-01T00:00:00Z", restorableUntil: "2026-12-31T00:00:00Z" }], total: 1, page: 1, pageSize: 25 };
    if (init?.method) throw new Error(`Unexpected ${init.method} ${path}`);
    return { data: [] };
  });
});
afterEach(() => cleanup());

describe("a workbook below 1280px", () => {
  it("offers nothing that changes it, and still offers looking around and export", async () => {
    await open();
    for (const name of WRITE_BUTTONS) expect(has(name), String(name)).toBe(false);
    for (const name of [/^View:/, /^Filter/, /^Sort/, /^Columns/, /^Runs/]) expect(has(name), String(name)).toBe(true);
    expect(screen.getByRole("searchbox", { name: "Search this workbook" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(false);
    // The person may run columns: the screen is what stops it, and nothing says otherwise.
    expect(screen.queryByText(RUN_ACCESS_MESSAGE)).toBeNull();
    expect(document.body.textContent).toContain(SMALL_SCREEN_EDITING);
    expect(document.body.textContent).not.toContain("needs permission");
  });

  it("leaves no way in through the grid: no editable cell, resizing or moving, and edits, clears and pastes send nothing", async () => {
    await open();
    expect(sheet.props.onResize).toBeUndefined();
    expect(sheet.props.onMove).toBeUndefined();
    expect(sheet.props.cell(0, 0).editable).toBeFalsy();
    await act(async () => {
      sheet.props.onSelection({ col: 0, row: 0, ranges: [{ x: 0, y: 0, width: 1, height: 1 }] });
      sheet.props.onEdit(0, 0, "changed");
      sheet.props.onClear([{ x: 0, y: 0, width: 1, height: 1 }]);
    });
    await paste("x\ny");
    expect(document.body.textContent).toContain(`You can look at this workbook but not change it. ${SMALL_SCREEN_EDITING}`);
    for (const key of [{ ctrlKey: true }, { metaKey: true }]) fireEvent.keyDown(screen.getByTestId("sheet"), { key: "z", ...key });
    fireEvent.keyDown(screen.getByTestId("sheet"), { key: "Delete" });
    await new Promise((r) => setTimeout(r, 50));
    expect(writes()).toEqual([]);
  });

  it("shows runs without pause, resume or cancel, and a cell's details without retry", async () => {
    await open();
    await click(/^Runs/);
    expect(await screen.findByRole("listitem", { name: "Work email run" })).toBeTruthy();
    for (const name of ["Pause", "Resume", "Cancel run"]) expect(has(name), name).toBe(false);
    await act(async () => sheet.props.onSelection({ col: 1, row: 0, ranges: [{ x: 1, y: 0, width: 1, height: 1 }] }));
    const panel = await screen.findByRole("complementary", { name: "Cell details" });
    expect(within(panel).queryByRole("button", { name: /Retry|Run this row/ })).toBeNull();
  });
});

describe("crossing 1280px without reloading", () => {
  it("brings editing back when widened and takes it away when narrowed", async () => {
    await open();
    await resize(false);
    for (const name of [/^Add rows/, /^Add column/, /^Run$/]) expect(has(name), String(name)).toBe(true);
    expect(sheet.props.onResize).toBeDefined();
    expect(sheet.props.cell(0, 0).editable).toBe(true);
    await resize(true);
    for (const name of WRITE_BUTTONS) expect(has(name), String(name)).toBe(false);
    expect(sheet.props.onResize).toBeUndefined();
  });

  it("drops a dialog that was open for a change", async () => {
    narrow = false;
    await open();
    await click(/^Add column/);
    expect(screen.getByRole("dialog").textContent).toContain("Add a column");
    await resize(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    await resize(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    await click(/^Add rows/);
    await click("Paste or type");
    expect(screen.getByRole("dialog").textContent).toContain("Paste or type rows");
    await resize(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    await resize(false);
    // A question that was dropped does not come back later to act.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes()).toEqual([]);
  });
});

describe("the workbook list below 1280px", () => {
  /** The real list page, so that what it decides from the screen's width is what is tested. */
  const list = (narrowNow: boolean) => {
    narrow = narrowNow;
    return page(<WorkbooksV2Page />);
  };

  it("opens workbooks and looks at deleted ones, but creates, renames, deletes and restores nothing", async () => {
    list(true);
    expect(await screen.findByText("Leads")).toBeTruthy();
    for (const name of [/New workbook/, /Start from a template/, /^Rename /, /^Duplicate /, /^Delete /]) expect(has(name), String(name)).toBe(false);
    await act(async () => void fireEvent.click(screen.getByRole("tab", { name: "Recently deleted" })));
    expect(await screen.findByText("Old leads")).toBeTruthy();
    expect(has(/^Restore/)).toBe(false);
    expect(writes()).toEqual([]);
  });

  it("offers them all on a wide screen", async () => {
    list(false);
    await screen.findByText("Leads");
    for (const name of [/New workbook/, /^Rename Leads/, /^Delete Leads/]) expect(has(name), String(name)).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("tab", { name: "Recently deleted" })));
    await screen.findByText("Old leads");
    expect(has("Restore Old leads")).toBe(true);
  });
});
