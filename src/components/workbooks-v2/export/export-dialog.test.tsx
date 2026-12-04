import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { RowsQuery } from "@/lib/workbooks-v2-view";
import { answerWith, fakeApi, newClient, sent, type Routes } from "../test-api";
import { EXPORT_POLL_MS, ExportDialog, LinkedExport, type ExportSelection } from "./export-dialog";

const blob = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useApiFetchBlob: () => blob, useAuthReady: () => true }));

const W = "/api/v1/workbooks-v2/w1/exports";
const columns = [
  { id: "n", name: "Name", type: "input", config: {} },
  { id: "e", name: "Email", type: "input", config: {} },
  { id: "h", name: "Hidden", type: "input", config: {} },
];
const PLAIN: RowsQuery = { filters: [], sorts: [], search: "" };
const NARROW: RowsQuery = { filters: [{ type: "source", sources: ["csv"] }], sorts: [{ columnId: "n", direction: "desc" }], search: "ann" };
const item = (over: Record<string, unknown> = {}) => ({ id: "x1", status: "ready", delivery: "download", rows: 40, rowsDone: 40, error: null, emailed: null, createdAt: "", ...over });
let routes: Routes;
const clicked = vi.fn();

function show(query = PLAIN, selection: ExportSelection = { count: 0, rowIds: [] }) {
  render(
    <QueryClientProvider client={newClient()}>
      <ExportDialog workbook={{ id: "w1", name: "Leads / 2026" }} columns={columns} hidden={new Set(["h"])} query={query} counts={{ shown: 12, all: 40 }} selection={selection} onClose={() => {}} />
    </QueryClientProvider>
  );
}
const submit = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Export" })));
const scope = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;

describe("Export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routes = { [`POST ${W}`]: () => ({ data: item() }), [`GET ${W}`]: () => ({ data: [] }) };
    answerWith(routes);
    blob.mockResolvedValue(new Blob(["a"]));
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked(this.download);
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("exports all rows with the shown columns, and saves the file", async () => {
    show();
    expect(scope(/^All rows \(40\)/).checked).toBe(true);
    expect([scope(/^Filtered rows/).disabled, scope(/^Selected rows/).disabled]).toEqual([true, true]);
    await submit();
    expect(sent("POST", W)).toEqual([{ scope: "all", columnIds: ["n", "e"] }]);
    expect(blob).toHaveBeenCalledWith(`${W}/x1/download`);
    expect(clicked).toHaveBeenCalledWith("Leads  2026.csv");
    expect(screen.getByRole("status").textContent).toContain("Exported 40 rows");
  });

  it("exports the filtered rows with exactly the filters, search and sort shown, in the workbook's column order unless moved", async () => {
    show(NARROW);
    expect(scope(/^Filtered rows \(12\)/).checked).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Hidden" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Name" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Name" }));
    await submit();
    expect(sent("POST", W)[0]).toEqual({ scope: "filtered", columnIds: ["n", "e", "h"], filters: NARROW.filters, search: "ann", sort: NARROW.sorts });
  });

  it("writes the columns in the order they are moved into", async () => {
    show();
    expect((screen.getByRole("button", { name: "Move Name up" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Move Email up" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Hidden" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Hidden up" }));
    await submit();
    expect(sent("POST", W)[0]).toEqual({ scope: "all", columnIds: ["e", "h", "n"] });
  });

  it("cancels an export being prepared, and stops following it", async () => {
    routes[`POST ${W}`] = () => ({ data: item({ delivery: "email", status: "queued", rows: 50_000, rowsDone: 0 }) });
    routes[`GET ${W}/x1`] = () => ({ data: item({ delivery: "email", status: "processing", rows: 50_000, rowsDone: 1_000 }) });
    routes[`POST ${W}/x1/cancel`] = () => ({ data: item({ delivery: "email", status: "cancelled", rows: 50_000 }) });
    show();
    await submit();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cancel export" })));
    expect(sent("POST", `${W}/x1/cancel`)).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Export cancelled. Nothing was sent.");
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(blob).not.toHaveBeenCalled();
  });

  it("says when an export finished before it could be cancelled", async () => {
    routes[`POST ${W}`] = () => ({ data: item({ delivery: "email", status: "queued", rows: 50_000, rowsDone: 0 }) });
    routes[`GET ${W}/x1`] = () => ({ data: item({ delivery: "email", status: "processing", rows: 50_000 }) });
    routes[`POST ${W}/x1/cancel`] = () => {
      throw new ApiError("This export has already finished.", 409, { code: "EXPORT_FINISHED", message: "This export has already finished." });
    };
    show();
    await submit();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Cancel export" })));
    expect(screen.getByRole("alert").textContent).toContain("already finished");
  });

  it("keeps following a ready export until its email is settled", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      routes[`POST ${W}`] = () => ({ data: item({ delivery: "email", rows: 20_000, emailed: null }) });
      let state = item({ delivery: "email", rows: 20_000, emailed: null });
      routes[`GET ${W}/x1`] = () => ({ data: state });
      show();
      await submit();
      expect(document.body.textContent).toContain("Emailing you the link");
      state = item({ delivery: "email", rows: 20_000, emailed: true });
      await act(async () => void (await vi.advanceTimersByTimeAsync(EXPORT_POLL_MS + 50)));
      expect(await screen.findByText(/has been emailed to you/)).toBeTruthy();
      expect(document.body.textContent).not.toContain("could not be sent");
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists earlier large exports, and opens one", async () => {
    routes[`GET ${W}`] = () => ({ data: [item({ id: "old", delivery: "email", rows: 20_000, emailed: true, createdAt: "2026-11-30T10:00:00Z" }), item({ id: "small" })] });
    show();
    const list = await screen.findByRole("region", { name: "Your recent large exports" });
    expect(list.querySelectorAll("li")).toHaveLength(1);
    expect(list.textContent).toContain("20,000 rows · Ready");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "View" })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Download" })));
    expect(blob).toHaveBeenCalledWith(`${W}/old/download`);
  });

  it("exports the ticked rows by id", async () => {
    show(NARROW, { count: 2, rowIds: [7, 3] });
    expect(scope(/^Selected rows \(2\)/).checked).toBe(true);
    await submit();
    expect(sent("POST", W)[0]).toMatchObject({ scope: "selected", rowIds: [7, 3] });
    expect(sent("POST", W)[0]).not.toHaveProperty("filters");
  });

  it("treats every shown row ticked as the filtered rows", () => {
    show(NARROW, { count: 12, rowIds: null });
    expect(scope(/^Filtered rows/).checked).toBe(true);
    expect(scope(/^Selected rows/).disabled).toBe(true);
  });

  it("needs a column, and limits how many ticked rows can be named", () => {
    show(PLAIN, { count: 10_001, rowIds: Array.from({ length: 10_001 }, (_, i) => i + 1) });
    expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("at most 10,000 ticked rows");
    fireEvent.click(scope(/^All rows/));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("follows a large export and says the link was emailed, downloading nothing by itself", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      routes[`POST ${W}`] = () => ({ data: item({ delivery: "email", status: "queued", rows: 50_000, rowsDone: 0 }) });
      let state = item({ delivery: "email", status: "processing", rows: 50_000, rowsDone: 20_000 });
      routes[`GET ${W}/x1`] = () => ({ data: state });
      show();
      await submit();
      await act(async () => void (await vi.advanceTimersByTimeAsync(EXPORT_POLL_MS + 50)));
      expect((await screen.findByRole("progressbar")).getAttribute("aria-valuenow")).toBe("20000");
      state = item({ delivery: "email", rows: 50_000, rowsDone: 50_000, emailed: true });
      await act(async () => void (await vi.advanceTimersByTimeAsync(EXPORT_POLL_MS + 50)));
      expect((await screen.findByText(/has been emailed to you/)).textContent).toContain("50,000");
      expect(blob).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [item({ delivery: "email", emailed: false }), /email could not be sent/],
    [item({ status: "failed", error: "The export was interrupted." }), /interrupted.*Try again/],
    [item({ status: "expired" }), /expired/],
    [item({ status: "cancelled" }), /cancelled/],
  ])("says how an export ended", async (answer, words) => {
    routes[`POST ${W}`] = () => ({ data: answer });
    show();
    await submit();
    expect(document.body.textContent).toMatch(words);
  });

  it("doesn't claim nothing was sent for a file removed after its link was emailed", async () => {
    const removed = "A person was erased and this file may have held them, so it was removed. Export again.";
    routes[`GET ${W}`] = () => ({ data: [item({ id: "old", status: "failed", error: removed, delivery: "email", rows: 20_000, emailed: true })] });
    show();
    const view = await screen.findByRole("button", { name: "View" });
    await act(async () => void fireEvent.click(view));
    expect(screen.getByRole("alert").textContent).toBe(removed);
  });

  it("says nothing was sent for one that failed before any email", async () => {
    routes[`GET ${W}`] = () => ({ data: [item({ id: "old", status: "failed", error: "The export was interrupted.", delivery: "email", rows: 20_000, emailed: null })] });
    show();
    const view = await screen.findByRole("button", { name: "View" });
    await act(async () => void fireEvent.click(view));
    expect(screen.getByRole("alert").textContent).toBe("The export was interrupted. Nothing was sent. Try again.");
  });

  it("shows what became of a file whose download is refused, instead of leaving it Ready", async () => {
    const removed = "A person was erased and this file may have held them, so it was removed. Export again.";
    routes[`GET ${W}`] = () => ({ data: [item({ id: "old", delivery: "email", rows: 20_000, emailed: true })] });
    routes[`GET ${W}/old`] = () => ({ data: item({ id: "old", status: "failed", error: removed, delivery: "email", rows: 20_000, emailed: true }) });
    blob.mockRejectedValue(new ApiError("This export failed. Export again.", 409, { code: "EXPORT_NOT_READY" }));
    show();
    const view = await screen.findByRole("button", { name: "View" });
    await act(async () => void fireEvent.click(view));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Download" })));
    expect(await screen.findByText(removed)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("does the same on the page an emailed link opens", async () => {
    let state = item({ delivery: "email", rows: 20_000, emailed: true });
    routes[`GET ${W}/x1`] = () => ({ data: state });
    render(
      <QueryClientProvider client={newClient()}>
        <LinkedExport workbook={{ id: "w1", name: "Leads" }} exportId="x1" onClose={() => {}} />
      </QueryClientProvider>
    );
    const button = await screen.findByRole("button", { name: "Download CSV" });
    state = item({ status: "expired", delivery: "email", rows: 20_000, emailed: true });
    blob.mockRejectedValue(new ApiError("This file has expired. Export again.", 410, { code: "EXPORT_EXPIRED" }));
    await act(async () => void fireEvent.click(button));
    expect(await screen.findByText("This file has expired. Export again.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
    expect(screen.queryByText(/could not be downloaded/)).toBeNull();
  });

  it("shows a refusal and a failed download", async () => {
    routes[`POST ${W}`] = () => {
      throw new ApiError("You may not export.", 403, { message: "You may not export." });
    };
    show();
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("You don’t have permission to do this. Ask a workspace owner or admin for access.");
    routes[`POST ${W}`] = () => ({ data: item() });
    blob.mockRejectedValue(new ApiError("Gone.", 404));
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("Gone.");
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  it("shows a queued export as queued, then as being prepared", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let state = item({ delivery: "email", status: "queued", rows: 50_000, rowsDone: 0 });
      routes[`POST ${W}`] = () => ({ data: state });
      // The first read of its progress may come at once, so it answers what the export is at the time.
      routes[`GET ${W}/x1`] = () => ({ data: state });
      show();
      await submit();
      expect(screen.getByRole("status").textContent).toBe("Queued: 50,000 rows are waiting to be prepared.");
      expect(document.body.textContent).toContain("A link will be emailed to you when it is ready.");
      state = item({ delivery: "email", status: "processing", rows: 50_000, rowsDone: 1_000 });
      await act(async () => void (await vi.advanceTimersByTimeAsync(EXPORT_POLL_MS + 50)));
      expect((await screen.findByText(/^Preparing 50,000 rows/)).textContent).toContain("1,000 done");
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers to try again when the export could not be queued, as the same request", async () => {
    routes[`POST ${W}`] = () => {
      throw new ApiError("The export couldn't be queued, so nothing will be emailed. Try again shortly.", 503, { code: "EXPORTS_UNAVAILABLE", message: "The export couldn't be queued, so nothing will be emailed. Try again shortly." });
    };
    show();
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("nothing will be emailed");
    routes[`POST ${W}`] = () => ({ data: item({ delivery: "email", status: "queued", rows: 50_000, rowsDone: 0 }) });
    routes[`GET ${W}/x1`] = () => ({ data: item({ delivery: "email", status: "queued", rows: 50_000, rowsDone: 0 }) });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(screen.getByRole("status").textContent).toContain("Queued");
    const keys = fakeApi.mock.calls.filter(([path, init]) => path === W && init?.method === "POST").map(([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("offers no retry for a refusal that asking again would not change", async () => {
    routes[`POST ${W}`] = () => {
      throw new ApiError("You may not export.", 403, { message: "You may not export." });
    };
    show();
    await submit();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("goes back to the choices to export again after one failed", async () => {
    routes[`POST ${W}`] = () => ({ data: item({ delivery: "email", status: "failed", error: "The file could not be prepared.", rows: 50_000 }) });
    show();
    await submit();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Export again" })));
    expect(screen.getByRole("button", { name: "Export" })).toBeTruthy();
  });

  it("opens the export an emailed link names, only for the person it is theirs", async () => {
    routes[`GET ${W}/x1`] = () => ({ data: item({ delivery: "email", rows: 20_000 }) });
    const linked = () =>
      render(
        <QueryClientProvider client={newClient()}>
          <LinkedExport workbook={{ id: "w1", name: "Leads" }} exportId="x1" onClose={() => {}} />
        </QueryClientProvider>
      );
    linked();
    // Found first, then clicked: nothing renders while waiting inside act().
    const button = await screen.findByRole("button", { name: "Download CSV" });
    await act(async () => void fireEvent.click(button));
    expect(clicked).toHaveBeenCalledWith("Leads.csv");
    cleanup();
    routes[`GET ${W}/x1`] = () => {
      throw new ApiError("Not found", 404);
    };
    linked();
    expect((await screen.findByRole("alert")).textContent).toContain("This export can’t be opened.");
    expect(screen.getByRole("alert").textContent).not.toContain("Reload");
  });
});
