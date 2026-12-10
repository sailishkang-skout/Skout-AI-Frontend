import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { FROM_SKOUT, SUPPRESSED, SUPPRESSED_NOTE } from "@/lib/workbooks-v2-grid";
import type { PasteBody, WorkbookRow } from "@/lib/workbooks-v2-rows";
import type { SheetProps } from "./sheet-types";
import { UnsavedChangesNotice } from "./unsaved-changes-notice";
import { WorkbookGrid } from "./workbook-grid";

/**
 * The grid's behaviour with the drawing library stood in for: `sheet.props` is what it was asked to draw, and calling
 * its callbacks is what a person selecting, typing and deleting does. The library itself is checked in a real browser.
 */
const sheet = vi.hoisted(() => ({ props: null as unknown as SheetProps }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeSheet(props: SheetProps) {
      sheet.props = props;
      return <div tabIndex={0} data-testid="sheet" />;
    },
}));
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useAuthReady: () => true }));

const rowsApi = vi.hoisted(() => ({ window: vi.fn(), query: vi.fn(), byIds: vi.fn(), deleteRows: vi.fn(), changes: vi.fn(), addRow: vi.fn(), editRow: vi.fn(), paste: vi.fn(), addColumn: vi.fn() }));
vi.mock("@/lib/workbooks-v2-rows", async (original) => ({ ...(await original<typeof import("@/lib/workbooks-v2-rows")>()), useWorkbookRowsApi: () => rowsApi }));
const viewsApi = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/workbooks-v2-view", async (original) => ({ ...(await original<typeof import("@/lib/workbooks-v2-view")>()), useViewsApi: () => viewsApi }));
const columnsApi = vi.hoisted(() => ({ addColumn: vi.fn(), updateColumn: vi.fn(), reorderColumns: vi.fn(), deleteColumn: vi.fn() }));
vi.mock("@/lib/workbooks-v2", async (original) => ({ ...(await original<typeof import("@/lib/workbooks-v2")>()), useWorkbooksV2Api: () => columnsApi }));
const listColumns = vi.hoisted(() => vi.fn());
vi.mock("@/lib/workbooks-v2-import", async (original) => ({ ...(await original<typeof import("@/lib/workbooks-v2-import")>()), useWorkbookImportApi: () => ({ columns: listColumns }) }));

type Column = { id: string; name: string; type: string; hidden?: boolean; frozen?: boolean; width?: number; config: Record<string, unknown> };
const NAME: Column = { id: "n", name: "Name", type: "input", config: {} };
const EMAIL: Column = { id: "e", name: "Email", type: "input", config: { dataType: "email" } };
const DOMAIN: Column = { id: "d", name: "Domain", type: "input", config: { dataType: "domain" } };
const FOUND: Column = { id: "f", name: "Found", type: "enrichment", config: {} };
// Grid order: Name 0, Email 1, Domain 2, Found 3, Source 4.

const cell = (value: unknown, over: Record<string, unknown> = {}) => ({ value, state: "found", foundVia: null, verification: null, ...over });
const row = (id: number, cells: Record<string, ReturnType<typeof cell>> = {}, type = "manual"): WorkbookRow => ({ id, prospectId: null, source: { type }, cells: cells as WorkbookRow["cells"] });

/** What the API holds. */
const server = { columns: [] as Column[], rows: [] as WorkbookRow[], nextId: 100 };
const clean = { added: 0, updated: 0, cellsWritten: 0, cellsCleared: 0, rowCount: 0, blankRows: 0, invalid: { count: 0 }, rejected: { count: 0 }, skippedColumns: [] };
const toCells = (cells: Record<string, string | null>) => Object.fromEntries(Object.entries(cells).flatMap(([k, v]) => (v === null ? [] : [[k, cell(v)]])));

function held<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

let client: QueryClient;
/** `keep`: the same app as before, as when a person comes back to a workbook. */
function show({ canEdit = true, viewId, keep = false }: { canEdit?: boolean; viewId?: string; keep?: boolean } = {}) {
  if (!keep) client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <WorkbookGrid workbook={{ id: "wb-1", name: "Leads" }} canEdit={canEdit} {...(viewId ? { viewId, onViewId: () => {} } : {})} />
    </QueryClientProvider>
  );
  return {
    ...view,
    another: (id: string) =>
      view.rerender(
        <QueryClientProvider client={client}>
          <WorkbookGrid workbook={{ id, name: id }} canEdit={canEdit} />
        </QueryClientProvider>
      ),
  };
}
const ready = async () => {
  await screen.findByTestId("sheet");
  await waitFor(() => expect(sheet.props.cell(0, 0).loading).toBeFalsy());
};
const text = (col: number, r: number) => sheet.props.cell(col, r).text;
const select = (col: number, r: number, width = 1, height = 1) =>
  act(() => sheet.props.onSelection({ col, row: r, ranges: [{ x: col, y: r, width, height }] }));
const type = (col: number, r: number, value: string) => act(async () => sheet.props.onEdit(col, r, value));
/** What the browser sends when someone presses Ctrl+V with the grid (or something else) focused. */
async function paste(value: string, target: HTMLElement | null = screen.queryByTestId("sheet") ?? screen.queryByTestId("paste-target")) {
  target?.focus();
  const event = new Event("paste", { cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { getData: (kind: string) => (kind === "text/plain" ? value : "") } });
  await act(async () => void window.dispatchEvent(event));
  return event;
}
const sent = (call = 0) => rowsApi.paste.mock.calls[call]![1] as PasteBody;
const incompatible = (columnId: string, dataType: string, looksLike: string | null, values = 2) =>
  new ApiError("Nothing was pasted.", 422, { code: "INCOMPATIBLE_COLUMN", retryable: false, details: { columns: [{ columnId, dataType, values, invalid: values, looksLike }] } });

describe("Workbook grid", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    server.columns = [NAME, EMAIL, DOMAIN, FOUND];
    server.rows = [row(1, { n: cell("Ann"), e: cell("ann@acme.com") }), row(2, { n: cell("Bo") }, "paste"), row(3, { n: cell("Cy") })];
    server.nextId = 100;
    listColumns.mockImplementation(async () => server.columns);
    rowsApi.window.mockImplementation(async (_wb: string, offset: number, limit: number) => ({
      data: server.rows.slice(offset, offset + limit),
      window: { total: server.rows.length, hasMore: offset + limit < server.rows.length },
    }));
    viewsApi.list.mockResolvedValue([]);
    columnsApi.addColumn.mockImplementation(async (_wb: string, spec: { name: string; type: string; config: Record<string, unknown> }) => {
      const made = { id: `new-${server.columns.length}`, name: spec.name, type: spec.type, config: spec.config };
      server.columns = [...server.columns, made];
      return { data: made, columns: server.columns };
    });
    columnsApi.updateColumn.mockImplementation(async (_wb: string, id: string, patch: Record<string, unknown>) => {
      server.columns = server.columns.map((c) => (c.id === id ? { ...c, ...patch } : c));
      return { data: server.columns.find((c) => c.id === id)!, columns: server.columns };
    });
    columnsApi.reorderColumns.mockImplementation(async (_wb: string, ids: string[]) => {
      server.columns = ids.map((id) => server.columns.find((c) => c.id === id)!);
      return { data: server.columns };
    });
    rowsApi.query.mockImplementation(async (_wb: string, query: { filters: Array<{ type: string; sources?: string[] }> }, offset: number, limit: number) => {
      const sources = query.filters.find((f) => f.type === "source")?.sources;
      const matching = server.rows.filter((r) => !sources || sources.includes(r.source.type));
      return { data: matching.slice(offset, offset + limit), window: { total: server.rows.length, matched: matching.length, hasMore: offset + limit < matching.length } };
    });
    rowsApi.byIds.mockImplementation(async (_wb: string, ids: number[]) => ({ data: server.rows.filter((r) => ids.includes(r.id)), window: { total: server.rows.length, hasMore: false } }));
    rowsApi.deleteRows.mockImplementation(async (_wb: string, ids: number[]) => {
      server.rows = server.rows.filter((r) => !ids.includes(r.id));
      return { data: { deleted: ids.length, rowCount: server.rows.length } };
    });
    rowsApi.addRow.mockImplementation(async (_wb: string, cells: Record<string, string>) => {
      const made = row(server.nextId++, toCells(cells));
      server.rows = [...server.rows, made];
      return { data: made, rowCount: server.rows.length };
    });
    rowsApi.editRow.mockImplementation(async (_wb: string, id: number, cells: Record<string, string | null>) => {
      server.rows = server.rows.map((r) => {
        if (r.id !== id) return r;
        const next: Record<string, unknown> = { ...r.cells, ...toCells(cells) };
        for (const [k, v] of Object.entries(cells)) if (v === null) delete next[k];
        return { ...r, cells: next as WorkbookRow["cells"] };
      });
      return { data: server.rows.find((r) => r.id === id)! };
    });
    rowsApi.paste.mockImplementation(async (_wb: string, body: PasteBody) => {
      const added = body.values.length - (body.start?.rows ?? 0);
      const addedRowIds: number[] = [];
      for (let i = 0; i < added; i++) {
        addedRowIds.push(server.nextId);
        server.rows = [...server.rows, row(server.nextId++, {}, "paste")];
      }
      return { data: { ...clean, added, addedRowIds, updated: body.start?.rows ?? 0, rowCount: server.rows.length } };
    });
    columnsApi.deleteColumn.mockImplementation(async (_wb: string, id: string) => {
      server.columns = server.columns.filter((c) => c.id !== id);
      return { columns: server.columns };
    });
    rowsApi.addColumn.mockImplementation(async (_wb: string, spec: { name: string; dataType: string }) => {
      const made = { id: `new-${server.columns.length}`, name: spec.name, type: "input", config: { dataType: spec.dataType } };
      server.columns = [...server.columns, made];
      return { data: made };
    });
  });
  afterEach(() => cleanup());

  // ── Deleting rows and columns (WB2-071) ────────────────────────────────────

  /** Ticks rows by their grid positions, as the sheet's row markers do. */
  const tick = (...positions: number[]) => act(() => sheet.props.onSelectedRows!(positions));
  /** Presses the confirming button inside the question, never the one in the toolbar that opened it. */
  const confirm = async (name: RegExp) => {
    const button = await within(await screen.findByRole("dialog")).findByRole("button", { name });
    await act(async () => void fireEvent.click(button));
  };

  it("deletes the ticked rows only after the question is answered, and says how many went", async () => {
    show();
    await ready();
    tick(0, 2);
    fireEvent.click(await screen.findByRole("button", { name: "Delete 2 rows" }));
    // Asked first: nothing is deleted while the question is open.
    await screen.findByRole("dialog", { name: "Delete 2 rows?" });
    expect(rowsApi.deleteRows).not.toHaveBeenCalled();

    await confirm(/^Delete 2 rows$/);
    await waitFor(() => expect(rowsApi.deleteRows).toHaveBeenCalledWith("wb-1", [1, 3]));
    await waitFor(() => expect(server.rows.map((r) => r.id)).toEqual([2]));
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("1 row"));
    await screen.findByText("Deleted 2 rows.");
    // The selection is gone, so the button is not offered again.
    expect(screen.queryByRole("button", { name: /^Delete \d+ rows?$/ })).toBeNull();
  });

  it("deletes nothing when the question is cancelled", async () => {
    show();
    await ready();
    tick(1);
    fireEvent.click(await screen.findByRole("button", { name: "Delete 1 row" }));
    await screen.findByRole("dialog", { name: "Delete this row?" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(rowsApi.deleteRows).not.toHaveBeenCalled();
    expect(server.rows).toHaveLength(3);
  });

  it("reads which rows are ticked from the API when every shown row is ticked under a filter", async () => {
    show();
    await ready();
    // Only the pasted row is shown, and the header tick selects every shown row.
    act(() => sheet.props.onSelectedRows!([0]));
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /Filter/ })));
    tick(0, 1, 2);
    fireEvent.click(await screen.findByRole("button", { name: /^Delete 3 rows$/ }));
    await confirm(/^Delete 3 rows$/);
    await waitFor(() => expect(rowsApi.deleteRows).toHaveBeenCalled());
    expect(rowsApi.deleteRows.mock.calls[0]![1]).toEqual([1, 2, 3]);
  });

  it("keeps the rows and shows why when the API refuses", async () => {
    show();
    await ready();
    rowsApi.deleteRows.mockRejectedValueOnce(new ApiError("Row not found", 404, { code: "NOT_FOUND", retryable: false }));
    tick(0);
    fireEvent.click(await screen.findByRole("button", { name: "Delete 1 row" }));
    await confirm(/^Delete row$/);
    await screen.findByText(/Reload the page/);
    expect(server.rows).toHaveLength(3);
    // The window stays open with the reason, so nothing is lost.
    expect(screen.queryByRole("dialog", { name: "Delete this row?" })).toBeTruthy();
  });

  it("deletes a column after the question, and leaves the others", async () => {
    show();
    await ready();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /^Columns/ })));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Email" }));
    await screen.findByRole("dialog", { name: "Delete “Email”?" });
    expect(columnsApi.deleteColumn).not.toHaveBeenCalled();

    await confirm(/^Delete column$/);
    await waitFor(() => expect(columnsApi.deleteColumn).toHaveBeenCalledWith("wb-1", "e"));
    await waitFor(() => expect(sheet.props.columns.map((c) => c.title)).toEqual(["Name", "Domain", "Found", "Source"]));
    expect(server.columns.map((c) => c.id)).toEqual(["n", "d", "f"]);
  });

  it("keeps the delete question open when the Columns panel closes, and still deletes", async () => {
    // The question belongs to the grid, not to the panel: inside the panel it was taken down the moment the pointer
    // went down outside it, so the button never acted and nothing was sent.
    show();
    await ready();
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /^Columns/ })));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Email" }));
    await screen.findByRole("dialog", { name: "Delete “Email”?" });
    // The panel closes on a pointer going down anywhere outside it — the question's own buttons included, since it is
    // drawn at the top of the page. That must not take the question down with it.
    await act(async () => void fireEvent.mouseDown(document.body));
    expect(screen.queryByRole("group", { name: "Columns" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Delete “Email”?" })).toBeTruthy();

    await confirm(/^Delete column$/);
    await waitFor(() => expect(columnsApi.deleteColumn).toHaveBeenCalledWith("wb-1", "e"));
    await waitFor(() => expect(server.columns.map((c) => c.id)).toEqual(["n", "d", "f"]));
  });

  it("keeps a column another column uses, and says which", async () => {
    show();
    await ready();
    columnsApi.deleteColumn.mockRejectedValueOnce(
      new ApiError("“Found” uses this column. Change or delete it first.", 409, { code: "COLUMN_IN_USE", retryable: false })
    );
    await act(async () => void fireEvent.click(await screen.findByRole("button", { name: /^Columns/ })));
    fireEvent.click(await screen.findByRole("button", { name: "Delete Name" }));
    await confirm(/^Delete column$/);
    await screen.findByText(/uses this column/);
    expect(server.columns.map((c) => c.id)).toEqual(["n", "e", "d", "f"]);
    expect(sheet.props.columns.map((c) => c.title)).toContain("Name");
  });

  // ── Looking ────────────────────────────────────────────────────────────────

  it("shows the rows with where they came from, the count, and an empty row to type in", async () => {
    show();
    await ready();
    expect(screen.getByTestId("row-count").textContent).toBe("3 rows");
    expect(sheet.props.columns.map((c) => c.title)).toEqual(["Name", "Email", "Domain", "Found", "Source"]);
    expect(sheet.props.rows).toBe(4);
    expect([text(0, 0), text(1, 0), text(4, 0), text(4, 1)]).toEqual(["Ann", "ann@acme.com", "Added by hand", "Pasted"]);
    expect([0, 1, 2, 3, 4].map((c) => sheet.props.cell(c, 3).editable)).toEqual([true, true, true, false, false]);
    expect(sheet.props.cell(3, 0).editable).toBe(false);
  });

  // ── Filtering by source ────────────────────────────────────────────────────

  const sourcesOnly = (...sources: string[]) => ({ filters: [{ type: "source", sources }], sorts: [], search: "" });
  const choose = async (label: string) => {
    if (!screen.queryByRole("group", { name: "Show rows from" })) fireEvent.click(screen.getByRole("button", { name: /^Source/ }));
    await act(async () => void fireEvent.click(screen.getByRole("checkbox", { name: label })));
  };
  const counted = (value: string) => waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe(value));

  it("shows only the rows from the chosen sources, counted, and every row again when cleared", async () => {
    server.rows = [row(1, { n: cell("Ann") }), row(2, { n: cell("Bo") }, "paste"), row(3, { n: cell("Cy") }, "csv")];
    show();
    await ready();
    expect(rowsApi.query).not.toHaveBeenCalled();
    await choose("Pasted");
    await counted("1 of 3 rows");
    await ready();
    expect(rowsApi.query).toHaveBeenLastCalledWith("wb-1", sourcesOnly("paste"), 0, 100);
    expect([text(0, 0), text(4, 0), sheet.props.rows]).toEqual(["Bo", "Pasted", 1]);

    await choose("CSV");
    await counted("2 of 3 rows");
    await ready();
    // In the list's order, however they were chosen.
    expect(rowsApi.query).toHaveBeenLastCalledWith("wb-1", sourcesOnly("csv", "paste"), 0, 100);
    expect([text(0, 0), text(0, 1)]).toEqual(["Bo", "Cy"]);
    expect(screen.getByRole("button", { name: "Source (2)" })).toBeTruthy();

    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Clear" })));
    await counted("3 rows");
    await ready();
    expect(sheet.props.rows).toBe(4);
  });

  it("edits one cell of a filtered row by its id, and adds, pastes and clears no blocks", async () => {
    show();
    await ready();
    await choose("Pasted");
    await counted("1 of 3 rows");
    await ready();
    await type(0, 0, "Bob");
    await waitFor(() => expect(rowsApi.editRow).toHaveBeenCalledWith("wb-1", 2, { n: "Bob" }));
    await type(0, 1, "New");
    select(0, 0);
    await paste("x\ny");
    expect(screen.getByText(/Clear the filters, sorting and search to paste/)).toBeTruthy();
    await act(async () => sheet.props.onClear([{ x: 0, y: 0, width: 2, height: 1 }]));
    expect(rowsApi.addRow).not.toHaveBeenCalled();
    expect(rowsApi.paste).not.toHaveBeenCalled();
  });

  it("says when no row matches, and clears the filter from there", async () => {
    show();
    await ready();
    await choose("Webhook");
    await screen.findByText("No rows match these filters.");
    expect(screen.getByTestId("row-count").textContent).toBe("0 of 3 rows");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Clear filters" })));
    await counted("3 rows");
  });

  it("windows a large filtered result, and starts another workbook unfiltered", async () => {
    server.rows = Array.from({ length: 1_000 }, (_, i) => row(i + 1, { n: cell(`p${i}`) }, i % 2 ? "csv" : "manual"));
    const view = show();
    await ready();
    await choose("CSV");
    await counted("500 of 1,000 rows");
    await ready();
    await act(async () => sheet.props.onVisibleRows(300, 330));
    await waitFor(() => expect(rowsApi.query).toHaveBeenCalledWith("wb-1", sourcesOnly("csv"), 300, 100));
    await waitFor(() => expect(text(0, 300)).toBe("p601"));
    // Only the windows near what is on screen are asked for.
    expect(rowsApi.query.mock.calls.map((c) => c[2]).sort((a, b) => a - b)).not.toContain(200);
    rowsApi.query.mockClear();
    view.another("wb-2");
    await counted("1,000 rows");
    expect(rowsApi.query).not.toHaveBeenCalled();
  });

  it("marks reused values and flagged ones, and says why on selection", async () => {
    server.rows = [row(1, { e: cell("a@acme.com", { foundVia: "cache", verification: "valid" }), d: cell("not a domain", { state: "error" }) })];
    show();
    await ready();
    expect(sheet.props.cell(1, 0).badge).toBe(FROM_SKOUT);
    expect(sheet.props.cell(0, 0).badge).toBeUndefined();
    expect(sheet.props.cell(2, 0).tone).toBe("invalid");
    select(1, 0);
    const details = screen.getByTestId("cell-details");
    expect(details.textContent).toContain("From your Skout data");
    expect(details.textContent).toContain("Verified");
    select(2, 0);
    expect(screen.getByTestId("cell-details").textContent).toContain("Doesn't fit this Domain column");
  });

  it("shades and labels a suppressed row, says what it means, and copies the label with where it came from", async () => {
    server.rows = [
      { ...row(1, { n: cell("Ann", { foundVia: "cache" }), e: cell("ann@acme.com"), d: cell("not a domain", { state: "error" }), f: cell(null, { state: "skipped", errorCode: "suppressed" }) }, "paste"), suppressed: true },
      { ...row(2, { n: cell("Bo", { foundVia: "cache" }) }), suppressed: false },
    ];
    show();
    await ready();
    expect(sheet.props.cell(0, 0)).toMatchObject({ text: "Ann", badge: SUPPRESSED, tone: "suppressed", editable: true });
    expect(sheet.props.cell(1, 0)).toMatchObject({ tone: "suppressed" });
    expect(sheet.props.cell(1, 0).badge).toBeUndefined();
    // A value that doesn't fit its column is still shown as such.
    expect(sheet.props.cell(2, 0).tone).toBe("invalid");
    expect(sheet.props.cell(4, 0)).toMatchObject({ text: `${SUPPRESSED} · Pasted`, tone: "suppressed" });
    expect(sheet.props.cell(0, 1)).toMatchObject({ badge: FROM_SKOUT });
    expect(sheet.props.cell(0, 1).tone).toBeUndefined();
    expect(text(4, 1)).toBe("Added by hand");
    expect((await sheet.props.loadCells({ x: 4, y: 0, width: 1, height: 1 }))[0]![0]!.text).toBe(`${SUPPRESSED} · Pasted`);

    select(1, 0);
    expect(screen.getByTestId("cell-details").textContent).toContain(SUPPRESSED_NOTE);
    select(3, 0);
    expect(screen.getByTestId("cell-details").textContent).toContain("Skipped because this person is suppressed");
    select(0, 1);
    expect(screen.getByTestId("cell-details").textContent).not.toContain(SUPPRESSED_NOTE);
  });

  it("labels a row as soon as what is typed in it is answered as suppressed", async () => {
    rowsApi.editRow.mockImplementation(async (_wb: string, id: number, cells: Record<string, string>) => {
      server.rows = server.rows.map((r) => (r.id === id ? { ...r, suppressed: true, cells: { ...r.cells, ...toCells(cells) } as WorkbookRow["cells"] } : r));
      return { data: server.rows.find((r) => r.id === id)! };
    });
    show();
    await ready();
    await type(1, 0, "gone@acme.com");
    await waitFor(() => expect(sheet.props.cell(0, 0).badge).toBe(SUPPRESSED));
    expect(sheet.props.cell(0, 1).badge).toBeUndefined();
  });

  it("gives a viewer no empty row, no editing and no pasting", async () => {
    show({ canEdit: false });
    await ready();
    expect(sheet.props.rows).toBe(3);
    expect(sheet.props.cell(0, 0).editable).toBe(false);
    expect(screen.queryByRole("button", { name: "Add column" })).toBeNull();
    await type(0, 0, "changed");
    act(() => sheet.props.onClear([{ x: 0, y: 0, width: 2, height: 2 }]));
    select(0, 0);
    await paste("x");
    expect(screen.getByRole("alert").textContent).toContain("not change it");
    expect([rowsApi.editRow, rowsApi.addRow, rowsApi.paste].flatMap((f) => f.mock.calls)).toEqual([]);
  });

  it("fetches rows beyond the first window as they come on screen, and for copying", async () => {
    server.rows = Array.from({ length: 450 }, (_, i) => row(i + 1, { n: cell(`row ${i + 1}`) }));
    show();
    await ready();
    expect(rowsApi.window.mock.calls.map((c) => c[1])).toEqual(expect.arrayContaining([0]));
    expect(rowsApi.window.mock.calls.some((c) => c[1] === 400)).toBe(false);
    const copied = await act(() => sheet.props.loadCells({ x: 0, y: 399, width: 1, height: 3 }));
    expect(copied.map((line) => line[0]!.text)).toEqual(["row 400", "row 401", "row 402"]);
    act(() => sheet.props.onVisibleRows(410, 430));
    await waitFor(() => expect(sheet.props.cell(0, 420).text).toBe("row 421"));
  });

  it("says when the rows cannot be loaded, and loads them on retry", async () => {
    // The app tries a failed load once more by itself before saying so.
    const down = new ApiError("Rows are unavailable.", 400, { message: "Rows are unavailable." });
    rowsApi.window.mockRejectedValueOnce(down).mockRejectedValueOnce(down);
    show();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Rows are unavailable.");
    expect(screen.queryByTestId("sheet")).toBeNull();
    fireEvent.click(within(alert).getByRole("button", { name: /try again/i }));
    await ready();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // ── Typing ─────────────────────────────────────────────────────────────────

  it("creates one row from the first value typed in the empty row, and puts the next value in it", async () => {
    const creating = held();
    const real = rowsApi.addRow.getMockImplementation()!;
    rowsApi.addRow.mockImplementation(async (...args: unknown[]) => (await creating.promise, real(...args)));
    show();
    await ready();
    await type(1, 3, "new@acme.com");
    // Shown at once, with another empty row after it, before the API has answered.
    expect(sheet.props.rows).toBe(5);
    expect(sheet.props.cell(1, 3)).toMatchObject({ text: "new@acme.com", tone: "pending" });
    expect(screen.getByTestId("row-count").textContent).toBe("3 rows · 1 being added");
    await type(0, 3, "Dee");
    expect(rowsApi.editRow).not.toHaveBeenCalled();
    await act(async () => creating.resolve());
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("4 rows"));
    expect(rowsApi.addRow).toHaveBeenCalledTimes(1);
    expect(rowsApi.addRow.mock.calls[0]).toEqual(["wb-1", { e: "new@acme.com" }, expect.any(String)]);
    expect(rowsApi.editRow).toHaveBeenCalledWith("wb-1", 100, { n: "Dee" });
    await waitFor(() => expect([text(0, 3), text(1, 3)]).toEqual(["Dee", "new@acme.com"]));
    expect(sheet.props.rows).toBe(5);
  });

  it("creates nothing when the empty row is left empty", async () => {
    show();
    await ready();
    select(0, 3);
    await type(0, 3, "");
    await type(1, 3, "   ");
    act(() => sheet.props.onClear([{ x: 0, y: 3, width: 1, height: 1 }]));
    act(() => sheet.props.onClear([{ x: 0, y: 3, width: 3, height: 1 }]));
    expect([rowsApi.addRow, rowsApi.editRow, rowsApi.paste].flatMap((f) => f.mock.calls)).toEqual([]);
    expect(sheet.props.rows).toBe(4);
  });

  it("never writes to a column that cannot be typed in", async () => {
    show();
    await ready();
    await type(3, 0, "x");
    await type(4, 3, "x");
    expect([rowsApi.addRow, rowsApi.editRow].flatMap((f) => f.mock.calls)).toEqual([]);
  });

  it("saves an edited cell, clears an emptied one, and ignores one left as it was", async () => {
    show();
    await ready();
    await type(0, 0, "Ann");
    expect(rowsApi.editRow).not.toHaveBeenCalled();
    await type(0, 0, "Anne");
    await type(1, 0, "");
    await waitFor(() => expect(rowsApi.editRow.mock.calls).toEqual([["wb-1", 1, { n: "Anne" }], ["wb-1", 1, { e: null }]]));
    await waitFor(() => expect([text(0, 0), text(1, 0)]).toEqual(["Anne", ""]));
  });

  // ── Pasting ────────────────────────────────────────────────────────────────

  it("pastes a block from the selected cell over the rows under it and on past the end", async () => {
    show();
    await ready();
    select(0, 1);
    const event = await paste("B\tb@x.com\tx.com\r\nC\t\t\r\nD\td@x.com\t\r\n");
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual({
      columnIds: ["n", "e", "d"],
      values: [["B", "b@x.com", "x.com"], ["C", "", ""], ["D", "d@x.com", ""]],
      start: { rowId: 2, endRowId: 3, rows: 2 },
    });
    expect(rowsApi.paste.mock.calls[0]![2]).toEqual(expect.any(String));
    await screen.findByText("Added 1 row and updated 2 rows.");
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("4 rows"));
  });

  it("makes every row new when pasting on the empty row", async () => {
    show();
    await ready();
    select(2, 3);
    await paste("a.com\nb.com");
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalled());
    expect(sent()).toEqual({ columnIds: ["d"], values: [["a.com"], ["b.com"]] });
  });

  it("looks up the last row of a paste that runs past what is loaded", async () => {
    server.rows = Array.from({ length: 450 }, (_, i) => row(i + 1));
    show();
    await ready();
    select(0, 5);
    await paste(Array.from({ length: 300 }, (_, i) => `v${i}`).join("\n"));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalled());
    expect(sent().start).toEqual({ rowId: 6, endRowId: 305, rows: 300 });
  });

  it("leaves alone a paste aimed somewhere else, such as the cell editor or another field", async () => {
    show();
    await ready();
    select(0, 0);
    const elsewhere = document.body.appendChild(document.createElement("input"));
    const event = await paste("x", elsewhere);
    expect(event.defaultPrevented).toBe(false);
    expect(rowsApi.paste).not.toHaveBeenCalled();
    elsewhere.remove();
  });

  it("asks for a cell first, and refuses more than one request can take", async () => {
    show();
    await ready();
    await paste("x");
    expect(screen.getByRole("alert").textContent).toContain("Select the cell");
    select(0, 0);
    await paste(Array.from({ length: 10_001 }, () => "x").join("\n"));
    expect(screen.getByRole("alert").textContent).toContain("at most 10,000 rows");
    await paste(" \n\n");
    expect(screen.getByRole("alert").textContent).toContain("nothing to paste");
    expect(rowsApi.paste).not.toHaveBeenCalled();
  });

  it("guides a list that went to the wrong column into the right one, as new rows", async () => {
    rowsApi.paste.mockRejectedValueOnce(incompatible("e", "email", "domain"));
    show();
    await ready();
    select(1, 0);
    await paste("a.com\nb.com");
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("“Email” takes Email values");
    expect(dialog.textContent).toContain("Nothing has been pasted yet");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add to “Domain”" }));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalledTimes(2));
    expect(sent(1)).toEqual({ columnIds: ["d"], values: [["a.com"], ["b.com"]] });
    expect(rowsApi.paste.mock.calls[1]![2]).not.toBe(rowsApi.paste.mock.calls[0]![2]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("creates the missing column for a list and adds it there", async () => {
    server.columns = [NAME, EMAIL];
    rowsApi.paste.mockRejectedValueOnce(incompatible("e", "email", "linkedin_url"));
    show();
    await ready();
    select(1, 0);
    await paste("linkedin.com/in/a\nlinkedin.com/in/b");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByRole("button", { name: /^Add to/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Create column “LinkedIn URL” (LinkedIn URL) and add them" }));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalledTimes(2));
    expect(rowsApi.addColumn.mock.calls[0]![1]).toEqual({ name: "LinkedIn URL", dataType: "linkedin_url" });
    expect(sent(1)).toEqual({ columnIds: ["new-2"], values: [["linkedin.com/in/a"], ["linkedin.com/in/b"]] });
  });

  it("asks where a list should go when the selected column cannot be edited", async () => {
    show();
    await ready();
    select(3, 0);
    await paste("a@x.com\nb@x.com");
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("“Found” can't be edited");
    expect(rowsApi.paste).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(rowsApi.paste).not.toHaveBeenCalled();
  });

  it("says which columns of a block are wrong, without offering to move it", async () => {
    rowsApi.paste.mockRejectedValueOnce(incompatible("e", "email", "domain"));
    show();
    await ready();
    select(0, 0);
    await paste("a\ta.com\nb\tb.com");
    expect((await screen.findByRole("alert")).textContent).toMatch(/Nothing was pasted\. “Email” takes Email values.*Check which cell/);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers to create the columns for a paste into an empty workbook", async () => {
    server.columns = [];
    server.rows = [];
    show();
    await screen.findByTestId("paste-target");
    await paste("a@x.com\tAnn\nb@x.com\tBo");
    const dialog = await screen.findByRole("dialog");
    expect(rowsApi.addColumn).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Create and paste" }));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalled());
    expect(rowsApi.addColumn.mock.calls.map((c) => c[1])).toEqual([{ name: "Email", dataType: "email" }, { name: "Column 2", dataType: "text" }]);
    expect(new Set(rowsApi.addColumn.mock.calls.map((c) => c[2])).size).toBe(2);
    expect(sent()).toEqual({ columnIds: ["new-0", "new-1"], values: [["a@x.com", "Ann"], ["b@x.com", "Bo"]] });
    await screen.findByTestId("sheet");
  });

  it("stays usable while a paste is on its way, and saves later changes after it", async () => {
    const pasting = held();
    const order: string[] = [];
    rowsApi.paste.mockImplementation(async () => {
      await pasting.promise;
      order.push("paste");
      return { data: { ...clean, added: 2 } };
    });
    rowsApi.editRow.mockImplementation(async () => (order.push("edit"), { data: server.rows[0]! }));
    show();
    await ready();
    select(0, 3);
    await paste("x\ny");
    expect(screen.getByRole("status").textContent).toBe("Pasting 2 rows…");
    await type(0, 0, "Anne");
    expect(sheet.props.cell(0, 0)).toMatchObject({ text: "Anne", tone: "pending", editable: true });
    expect(order).toEqual([]);
    await act(async () => pasting.resolve());
    await waitFor(() => expect(order).toEqual(["paste", "edit"]));
  });

  // ── Clearing ───────────────────────────────────────────────────────────────

  it("clears one cell by editing it, and a block of cells in one request", async () => {
    show();
    await ready();
    act(() => sheet.props.onClear([{ x: 0, y: 0, width: 1, height: 1 }]));
    await waitFor(() => expect(rowsApi.editRow).toHaveBeenCalledWith("wb-1", 1, { n: null }));
    act(() => sheet.props.onClear([{ x: 1, y: 1, width: 4, height: 3 }]));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalled());
    // Only input columns, and only rows that exist.
    expect(sent()).toEqual({ columnIds: ["e", "d"], values: [["", ""], ["", ""]], start: { rowId: 2, endRowId: 3, rows: 2 } });
  });

  it("asks before clearing many cells", async () => {
    server.rows = Array.from({ length: 60 }, (_, i) => row(i + 1, { n: cell(`n${i}`) }));
    show();
    await ready();
    act(() => sheet.props.onClear([{ x: 0, y: 0, width: 1, height: 51 }]));
    let dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Clear 51 cells?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(rowsApi.paste).not.toHaveBeenCalled();
    act(() => sheet.props.onClear([{ x: 0, y: 0, width: 1, height: 51 }]));
    dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear cells" }));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalledTimes(1));
    expect(sent().start).toEqual({ rowId: 1, endRowId: 51, rows: 51 });
    // A small block goes straight through.
    act(() => sheet.props.onClear([{ x: 0, y: 0, width: 1, height: 50 }]));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalledTimes(2));
  });

  it("refuses to clear more than one request can take", async () => {
    server.rows = Array.from({ length: 3 }, (_, i) => row(i + 1));
    rowsApi.window.mockResolvedValue({ data: server.rows, window: { total: 10_001, hasMore: true } });
    show();
    await ready();
    act(() => sheet.props.onClear([{ x: 0, y: 0, width: 1, height: 10_001 }]));
    expect(screen.getByRole("alert").textContent).toContain("Clear at most 10,000 rows");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("warns before the page is left while any workbook still has changes to save", async () => {
    const creating = held();
    const real = rowsApi.addRow.getMockImplementation()!;
    rowsApi.addRow.mockImplementation(async (...args: unknown[]) => (await creating.promise, real(...args)));
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const view = show();
    await ready();
    expect(leave()).toBe(false);
    await type(0, 3, "Dee");
    expect(leave()).toBe(true);
    view.another("wb-2");
    await ready();
    expect(leave()).toBe(true);
    await act(async () => creating.resolve());
    await waitFor(() => expect(leave()).toBe(false));
  });

  // ── Failures ───────────────────────────────────────────────────────────────

  it("offers to try a change again with the same key when the answer never came", async () => {
    rowsApi.addRow.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    show();
    await ready();
    await type(0, 3, "Dee");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("couldn’t be saved");
    expect(sheet.props.cell(0, 3).text).toBe("Dee");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("4 rows"));
    expect(rowsApi.addRow.mock.calls[1]).toEqual(rowsApi.addRow.mock.calls[0]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("retries a failed paste as exactly the same request", async () => {
    rowsApi.paste.mockRejectedValueOnce(new ApiError("Server error", 500, {}));
    show();
    await ready();
    select(0, 1);
    await paste("x\ny");
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(rowsApi.paste).toHaveBeenCalledTimes(2));
    expect(rowsApi.paste.mock.calls[1]).toEqual(rowsApi.paste.mock.calls[0]);
  });

  it("drops a discarded change", async () => {
    rowsApi.addRow.mockRejectedValue(new TypeError("Failed to fetch"));
    show();
    await ready();
    await type(0, 3, "Dee");
    fireEvent.click(await screen.findByRole("button", { name: "Discard it" }));
    await waitFor(() => expect(sheet.props.rows).toBe(4));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(rowsApi.addRow).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the row limit", new ApiError("This workspace allows 3 rows per workbook.", 422, { code: "ROW_LIMIT_EXCEEDED", message: "This workspace allows 3 rows per workbook.", retryable: false })],
    ["lost access", new ApiError("You don't have permission to do that.", 403, { message: "You don't have permission to do that.", retryable: false })],
    ["changed rows", new ApiError("The rows changed while you were pasting.", 409, { code: "ROWS_CHANGED", message: "The rows changed while you were pasting.", retryable: false })],
  ])("reports %s and does not offer to resend", async (_name, error) => {
    rowsApi.paste.mockRejectedValue(error);
    show();
    await ready();
    select(0, 0);
    await paste("x");
    expect((await screen.findByRole("alert")).textContent).toContain(error.status === 403 ? "You don’t have permission to do this. Ask a workspace owner or admin for access." : error.message);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(rowsApi.paste).toHaveBeenCalledTimes(1);
  });

  it("takes a typed row away again when the API refuses it", async () => {
    rowsApi.addRow.mockRejectedValue(new ApiError("Full", 422, { message: "This workbook is full.", retryable: false }));
    show();
    await ready();
    await type(0, 3, "Dee");
    expect((await screen.findByRole("alert")).textContent).toContain("This workbook is full.");
    expect(sheet.props.rows).toBe(4);
  });

  // ── Columns and workbooks ──────────────────────────────────────────────────

  const addInput = (type: string, name: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: type }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Column name"), { target: { value: name } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add column" }));
    return dialog;
  };

  it("adds an input column", async () => {
    show();
    await ready();
    addInput("LinkedIn URL", " Profile ");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(columnsApi.addColumn.mock.calls[0]![1]).toEqual({ name: "Profile", type: "input", config: { dataType: "linkedin_url" } });
    await waitFor(() => expect(sheet.props.columns.map((c) => c.title)).toContain("Profile"));
    expect(rowsApi.paste).not.toHaveBeenCalled();
  });

  it("says why a column could not be added, keeps the dialog open and shows no column", async () => {
    columnsApi.addColumn.mockRejectedValueOnce(new ApiError("A workbook can have 200 columns.", 422, { message: "A workbook can have 200 columns." }));
    show();
    await ready();
    const dialog = addInput("Text", "One more");
    expect((await within(dialog).findByRole("alert")).textContent).toContain("A workbook can have 200 columns.");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(sheet.props.columns.map((c) => c.title)).not.toContain("One more");
  });

  it("keeps saving one workbook's changes after another is opened, and shows nothing of them there", async () => {
    const creating = held();
    const real = rowsApi.addRow.getMockImplementation()!;
    rowsApi.addRow.mockImplementation(async (...args: unknown[]) => (await creating.promise, real(...args)));
    const view = show();
    await ready();
    await type(0, 3, "Dee");
    await type(1, 3, "dee@x.com");
    view.another("wb-2");
    await ready();
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("3 rows"));
    expect(screen.queryByRole("status")).toBeNull();
    await act(async () => creating.resolve());
    await waitFor(() => expect(rowsApi.editRow).toHaveBeenCalledWith("wb-1", 100, { e: "dee@x.com" }));
    expect(rowsApi.addRow.mock.calls[0]![0]).toBe("wb-1");
  });

  it("shows a cell a run changes without reloading", async () => {
    server.rows = [row(1, { n: cell("Ada") })];
    const answer = rowsApi.window.getMockImplementation()!;
    rowsApi.window.mockImplementation(async (...args: unknown[]) => ({ ...(await answer(...args)), cursor: "c0" }));
    rowsApi.changes
      .mockResolvedValueOnce({ data: { cursor: "c1", resync: false, cells: [{ rowId: 1, columnId: "f", cell: cell("+14155550100") }], runs: [] } })
      .mockImplementation(() => new Promise(() => {}));
    show();
    await ready();
    await waitFor(() => expect(text(3, 0)).toBe("+14155550100"));
    expect(rowsApi.window).toHaveBeenCalledTimes(1);
    expect(rowsApi.changes).toHaveBeenCalledWith("wb-1", "c0", 25, expect.any(AbortSignal));
  });

  it("works out formula columns here, and again as soon as an input is typed", async () => {
    server.columns = [NAME, { id: "u", name: "Upper", type: "formula", config: { fn: "change_case", source: { columnId: "n" }, case: "upper" } }];
    // What is stored is out of date; the row on screen is worked out afresh.
    server.rows = [row(1, { n: cell("ada"), u: cell("STALE") })];
    const saved = held<{ data: WorkbookRow }>();
    rowsApi.editRow.mockImplementation(() => saved.promise);
    show();
    await ready();
    expect(text(1, 0)).toBe("ADA");
    expect(sheet.props.cell(1, 0).editable).toBe(false);
    await type(0, 0, "grace");
    expect(text(1, 0)).toBe("GRACE");
    await type(0, 0, "");
    expect(text(1, 0)).toBe("");
  });

  // ── Undo (WB2-071) ─────────────────────────────────────────────────────────

  const undo = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Undo" })));
  const stored = (id: number, column: string) => server.rows.find((r) => r.id === id)?.cells[column]?.value;
  const said = (words: RegExp) => screen.findByText(words);

  it("undoes an edit, then a typed row, newest first", async () => {
    show();
    await ready();
    expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true);
    select(0, 3);
    await type(0, 3, "Dee");
    await waitFor(() => expect(server.rows).toHaveLength(4));
    await waitFor(() => expect(text(0, 3)).toBe("Dee"));
    select(0, 0);
    await type(0, 0, "Anne");
    await waitFor(() => expect(stored(1, "n")).toBe("Anne"));
    await undo();
    await said(/Undid an edit/);
    expect(stored(1, "n")).toBe("Ann");
    expect(server.rows).toHaveLength(4);
    await undo();
    await said(/Undid adding a row/);
    expect(rowsApi.deleteRows).toHaveBeenCalledWith("wb-1", [100]);
    expect(server.rows).toHaveLength(3);
  });

  it("leaves alone a cell someone else changed, and a row that has since gained a result", async () => {
    show();
    await ready();
    select(0, 3);
    await type(0, 3, "Dee");
    await waitFor(() => expect(text(0, 3)).toBe("Dee"));
    select(0, 0);
    await type(0, 0, "Anne");
    await waitFor(() => expect(stored(1, "n")).toBe("Anne"));
    // Another person types over the cell, and a run adds a result to the new row.
    server.rows = server.rows.map((r) => (r.id === 1 ? { ...r, cells: { ...r.cells, n: cell("Annabel") } } : r.id === 100 ? { ...r, cells: { ...r.cells, f: cell("+1 415") } } : r)) as WorkbookRow[];
    rowsApi.editRow.mockClear();
    await undo();
    await said(/Nothing was undone\. 1 cell or row was left/);
    await undo();
    await waitFor(() => expect(rowsApi.byIds).toHaveBeenLastCalledWith("wb-1", [100]));
    expect(rowsApi.editRow).not.toHaveBeenCalled();
    expect(rowsApi.deleteRows).not.toHaveBeenCalled();
    expect([stored(1, "n"), stored(100, "f")]).toEqual(["Annabel", "+1 415"]);
  });

  it("keeps only the last 20 steps, and undoes with the keyboard", async () => {
    show();
    await ready();
    select(0, 0);
    for (let i = 1; i <= 22; i++) {
      await type(0, 0, `v${i}`);
      await waitFor(() => expect(stored(1, "n")).toBe(`v${i}`));
      await waitFor(() => expect(text(0, 0)).toBe(`v${i}`));
    }
    for (let i = 21; i >= 2; i--) {
      screen.getByTestId("sheet").focus();
      await act(async () => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }));
      await waitFor(() => expect(stored(1, "n")).toBe(`v${i}`));
    }
    await waitFor(() => expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(true));
    expect(stored(1, "n")).toBe("v2");
  });

  it("undoes a paste: the old values come back and the rows it made are deleted", async () => {
    rowsApi.paste.mockImplementation(async () => {
      server.rows = [...server.rows.map((r) => (r.id === 3 ? { ...r, cells: { n: cell("X") } } : r)), row(100, { n: cell("Y") }, "paste")] as WorkbookRow[];
      return { data: { ...clean, added: 1, addedRowIds: [100], updated: 1, rowCount: 4 } };
    });
    show();
    await ready();
    select(0, 2);
    await paste("X\nY");
    await waitFor(() => expect(server.rows).toHaveLength(4));
    await said(/Added 1 row and updated 1 row/i);
    await undo();
    await said(/Undid a paste/);
    expect(stored(3, "n")).toBe("Cy");
    expect(server.rows.map((r) => r.id)).toEqual([1, 2, 3]);
  });

  it("types into the row that was selected even if rows moved meanwhile", async () => {
    show();
    await ready();
    select(0, 1);
    // Someone deletes the first row, and the windows are read again.
    server.rows = server.rows.slice(1);
    await act(async () => void (await client.invalidateQueries({ queryKey: ["workbooks-v2", "wb-1", "rows"] })));
    await waitFor(() => expect(text(0, 0)).toBe("Bo"));
    await waitFor(() => expect(sheet.props.selection).toMatchObject({ col: 0, row: 0 }));
    // The editor was opened where the row used to be.
    await type(0, 1, "Bobby");
    await waitFor(() => expect(rowsApi.editRow).toHaveBeenCalledWith("wb-1", 2, { n: "Bobby" }));
  });

  // ── Filters, sorting, search and views (WB2-072) ───────────────────────────

  const open = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const lastQuery = () => rowsApi.query.mock.calls.at(-1)![1];

  it("asks the API to filter by a column's value and to sort, never filtering what is loaded", async () => {
    show();
    await ready();
    open(/^Filter/);
    const form = screen.getByRole("form", { name: "Add a filter" });
    fireEvent.change(within(form).getByLabelText("Filter by"), { target: { value: "e" } });
    fireEvent.change(within(form).getByLabelText("Condition"), { target: { value: "has_value" } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add filter" })));
    await waitFor(() => expect(lastQuery().filters).toEqual([{ type: "value", columnId: "e", op: "has_value" }]));
    open(/^Sort/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add a sort" })));
    await act(async () => void fireEvent.change(screen.getByLabelText("Sort 1 direction"), { target: { value: "desc" } }));
    await waitFor(() => expect(lastQuery().sorts).toEqual([{ columnId: "n", direction: "desc" }]));
    expect(screen.getByRole("button", { name: "Filter (1)" })).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Clear filters and sorting" })));
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("3 rows"));
  });

  it("changes a filter that is already there, including to several values", async () => {
    show();
    await ready();
    open(/^Filter/);
    const form = () => screen.getByRole("form", { name: /filter/i });
    fireEvent.change(within(form()).getByLabelText("Value"), { target: { value: "ann" } });
    await act(async () => void fireEvent.click(within(form()).getByRole("button", { name: "Add filter" })));
    await waitFor(() => expect(lastQuery().filters).toEqual([{ type: "value", columnId: "n", op: "contains", value: "ann" }]));
    fireEvent.click(screen.getByRole("button", { name: "Edit filter: Name contains “ann”" }));
    expect((within(form()).getByLabelText("Value") as HTMLInputElement).value).toBe("ann");
    fireEvent.change(within(form()).getByLabelText("Condition"), { target: { value: "in" } });
    fireEvent.change(within(form()).getByLabelText("Values, separated by commas"), { target: { value: "Ann, Bo ," } });
    await act(async () => void fireEvent.click(within(form()).getByRole("button", { name: "Save filter" })));
    await waitFor(() => expect(lastQuery().filters).toEqual([{ type: "value", columnId: "n", op: "in", value: ["Ann", "Bo"] }]));
    expect(screen.getByRole("button", { name: "Filter (1)" })).toBeTruthy();
    expect(within(form()).getByRole("button", { name: "Add filter" })).toBeTruthy();
  });

  it("keeps a failed change after the workbook is left, and offers it again on return", async () => {
    rowsApi.editRow.mockRejectedValueOnce(new ApiError("The service is unavailable.", 503));
    const view = show();
    await ready();
    select(0, 0);
    await type(0, 0, "Anne");
    await screen.findByText(/A change couldn’t be saved/);
    view.unmount();
    const leaving = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    const elsewhere = render(
      <QueryClientProvider client={client}>
        <UnsavedChangesNotice />
      </QueryClientProvider>
    );
    expect((await screen.findByRole("link", { name: "Open the workbook to see them" })).getAttribute("href")).toBe("/enrichment/workbooks-v2/wb-1");
    elsewhere.unmount();
    show({ keep: true });
    await screen.findByText(/A change couldn’t be saved/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    await waitFor(() => expect(server.rows[0]!.cells.n!.value).toBe("Anne"));
  });

  it("says on return that a change was refused while the workbook was closed", async () => {
    const saving = held();
    rowsApi.editRow.mockImplementationOnce(async () => {
      await saving.promise;
      throw new ApiError("You may no longer edit this workbook.", 403, { message: "You may no longer edit this workbook." });
    });
    const view = show();
    await ready();
    select(0, 0);
    await type(0, 0, "Anne");
    view.unmount();
    await act(async () => saving.resolve());
    show({ keep: true });
    expect(await screen.findByText(/before leaving this workbook was not saved\. You don’t have permission to do this/)).toBeTruthy();
  });

  it("will not add a filter that is missing its value", async () => {
    show();
    await ready();
    open(/^Filter/);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Add filter" })));
    expect(screen.getByRole("alert").textContent).toBe("Enter a value for “Name”.");
    expect(rowsApi.query).not.toHaveBeenCalled();
  });

  it("waits for typing to stop before searching, and says when nothing matches", async () => {
    rowsApi.query.mockResolvedValue({ data: [], window: { total: 3, matched: 0, hasMore: false } });
    show();
    await ready();
    const box = screen.getByRole("searchbox", { name: "Search this workbook" });
    for (const value of ["z", "zz", "zzz"]) fireEvent.change(box, { target: { value } });
    expect(rowsApi.query).not.toHaveBeenCalled();
    await screen.findByText("No rows match “zzz”.");
    expect(rowsApi.query).toHaveBeenCalledTimes(1);
    expect(lastQuery().search).toBe("zzz");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Clear search and filters" })));
    await waitFor(() => expect(screen.getByTestId("row-count").textContent).toBe("3 rows"));
  });

  it("shows a search that failed and tries it again", async () => {
    const answer = rowsApi.query.getMockImplementation()!;
    rowsApi.query.mockRejectedValue(new ApiError("Search is unavailable.", 422));
    show();
    await ready();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "ann" } });
    const alert = await screen.findByRole("alert", {}, { timeout: 5_000 });
    rowsApi.query.mockImplementation(answer);
    await act(async () => void fireEvent.click(within(alert).getByRole("button", { name: /try again|retry/i })));
    await ready();
    expect(lastQuery().search).toBe("ann");
  });

  const SAVED = { id: "v1", name: "Pasted only", filters: [{ type: "source", sources: ["paste"] }], sorts: [], hiddenColumns: ["d"], updatedAt: "2026-12-01T00:00:00Z" };

  it("opens a saved view with its filters and hidden columns, asking for no rows without them", async () => {
    viewsApi.list.mockResolvedValue([SAVED]);
    show({ viewId: "v1" });
    await ready();
    expect(rowsApi.window).not.toHaveBeenCalled();
    expect(lastQuery().filters).toEqual(SAVED.filters);
    expect(sheet.props.columns.map((c) => c.title)).toEqual(["Name", "Email", "Found", "Source"]);
    expect(screen.getByRole("button", { name: "View: Pasted only" })).toBeTruthy();
    expect(columnsApi.updateColumn).not.toHaveBeenCalled();
  });

  it("saves, changes, renames and deletes a view", async () => {
    viewsApi.create.mockImplementation(async (_wb: string, view: object) => ({ id: "v2", updatedAt: "", ...view }));
    viewsApi.update.mockImplementation(async (_wb: string, id: string, patch: object) => ({ ...SAVED, id, name: "Mine", filters: [], ...patch }));
    viewsApi.remove.mockResolvedValue({ data: { id: "v2" } });
    show();
    await ready();
    await choose("Pasted");
    await counted("1 of 3 rows");
    open(/^View: All rows/);
    fireEvent.click(screen.getByRole("button", { name: "Save as new view" }));
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("View name"), { target: { value: " Mine " } });
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save view" })));
    expect(viewsApi.create.mock.calls[0]![1]).toEqual({ name: "Mine", filters: SAVED.filters, sorts: [], hiddenColumns: [] });
    await screen.findByRole("button", { name: "View: Mine" });

    await choose("CSV");
    await screen.findByRole("button", { name: "View: Mine (changed)" });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
    expect(viewsApi.update.mock.calls[0]![2]).toMatchObject({ filters: [{ type: "source", sources: ["csv", "paste"] }] });

    await screen.findByRole("button", { name: "View: Mine" });
    if (!screen.queryByRole("button", { name: "Rename view" })) open(/^View: Mine/);
    fireEvent.click(screen.getByRole("button", { name: "Rename view" }));
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText("View name"), { target: { value: "Ours" } });
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rename" })));
    expect(viewsApi.update.mock.calls[1]![2]).toEqual({ name: "Ours" });

    await screen.findByRole("button", { name: /^View: Ours/ });
    if (!screen.queryByRole("button", { name: "Delete view" })) open(/^View: Ours/);
    fireEvent.click(screen.getByRole("button", { name: "Delete view" }));
    await act(async () => void fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete view" })));
    expect(viewsApi.remove).toHaveBeenCalledWith("wb-1", "v2");
    await screen.findByRole("button", { name: "View: All rows" });
  });

  // ── Columns and selection (WB2-071) ────────────────────────────────────────

  it("hides, renames, freezes and moves columns, saving each on the column", async () => {
    show();
    await ready();
    open(/^Columns/);
    await act(async () => void fireEvent.click(screen.getByRole("checkbox", { name: "Show Domain" })));
    expect(columnsApi.updateColumn).toHaveBeenLastCalledWith("wb-1", "d", { hidden: true });
    expect(sheet.props.columns.map((c) => c.title)).toEqual(["Name", "Email", "Found", "Source"]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Freeze Name" })));
    expect(columnsApi.updateColumn).toHaveBeenLastCalledWith("wb-1", "n", { frozen: true });
    await waitFor(() => expect(sheet.props.freeze).toBe(1));
    fireEvent.click(screen.getByRole("button", { name: "Rename Email" }));
    fireEvent.change(screen.getByLabelText("New name for Email"), { target: { value: "domain" } });
    expect(screen.getByRole("alert").textContent).toBe("Another column already has this name.");
    fireEvent.change(screen.getByLabelText("New name for Email"), { target: { value: "Work email" } });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(columnsApi.updateColumn).toHaveBeenLastCalledWith("wb-1", "e", { name: "Work email" });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Move Found left" })));
    expect(columnsApi.reorderColumns).toHaveBeenCalledWith("wb-1", ["n", "e", "f", "d"], ["n", "e", "d", "f"]);
  });

  it("resizes and drags columns by id, and puts a refused width back", async () => {
    show();
    await ready();
    act(() => sheet.props.onResize!(1, 320.4, false));
    expect(sheet.props.columns[1]!.width).toBe(320);
    expect(columnsApi.updateColumn).not.toHaveBeenCalled();
    await act(async () => sheet.props.onResize!(1, 5000, true));
    expect(columnsApi.updateColumn).toHaveBeenCalledWith("wb-1", "e", { width: 1000 });
    columnsApi.updateColumn.mockRejectedValueOnce(new ApiError("No.", 403, { message: "You may not change this." }));
    await act(async () => sheet.props.onResize!(0, 400, true));
    await said(/The column could not be changed\. You don’t have permission to do this/);
    await waitFor(() => expect(sheet.props.columns[0]!.width).toBe(180));
    await act(async () => sheet.props.onMove!(0, 1));
    expect(columnsApi.reorderColumns.mock.calls[0]![1]).toEqual(["e", "n", "d", "f"]);
    // The Source column is not one of the workbook's.
    await act(async () => sheet.props.onMove!(4, 0));
    expect(columnsApi.reorderColumns).toHaveBeenCalledTimes(1);
  });

  it("counts ticked rows and keeps them ticked by id when they move", async () => {
    show();
    await ready();
    act(() => sheet.props.onSelectedRows!([1, 2]));
    expect(screen.getByTestId("row-count").textContent).toContain("2 rows selected");
    server.rows = server.rows.slice(1);
    await act(async () => void (await client.invalidateQueries({ queryKey: ["workbooks-v2", "wb-1", "rows"] })));
    await waitFor(() => expect(sheet.props.selectedRows).toEqual([0, 1]));
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByTestId("row-count").textContent).toBe("2 rows");
  });

  it("gives a viewer filters and hiding, and nothing that changes the workbook", async () => {
    show({ canEdit: false });
    await ready();
    for (const name of ["Undo", "Add column"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect([sheet.props.onResize, sheet.props.onMove]).toEqual([undefined, undefined]);
    open(/^Columns/);
    expect(screen.queryByRole("button", { name: "Rename Name" })).toBeNull();
    await act(async () => void fireEvent.click(screen.getByRole("checkbox", { name: "Show Domain" })));
    expect(sheet.props.columns.map((c) => c.title)).not.toContain("Domain");
    open(/^View:/);
    expect(screen.queryByRole("button", { name: "Save as new view" })).toBeNull();
    expect(columnsApi.updateColumn).not.toHaveBeenCalled();
  });
});
