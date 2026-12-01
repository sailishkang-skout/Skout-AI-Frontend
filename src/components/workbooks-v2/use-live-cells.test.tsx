import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { WorkbookCell, WorkbookChanges, WorkbookRowWindow } from "@/lib/workbooks-v2-rows";
import { GAP_MS, RETRY_MS, useLiveCells } from "./use-live-cells";
import { rowsKey } from "./use-row-window";

const changes = vi.hoisted(() => vi.fn());
vi.mock("@/lib/workbooks-v2-rows", () => ({ useWorkbookRowsApi: () => ({ changes }) }));

const cell = (value: string | null, state = "found"): WorkbookCell => ({ value, state, foundVia: null, verification: null });
const page = (ids: number[]): WorkbookRowWindow => ({
  data: ids.map((id) => ({ id, prospectId: null, source: { type: "manual" }, cells: { a: cell(`old ${id}`) } })),
  window: { total: ids.length, hasMore: false },
  cursor: "c0",
});
const answer = (cursor: string, over: Partial<WorkbookChanges> = {}) => ({ data: { cursor, resync: false, cells: [], runs: [], ...over } });
/** The next request stays open, as a real one does when nothing changes. */
const open = () => new Promise<never>(() => {});

const KEY = [...rowsKey("wb"), 0];
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
const follow = (workbookId = "wb", from: string | undefined = "c0") => renderHook((props) => useLiveCells(props.id, props.from), { wrapper, initialProps: { id: workbookId, from } });
const later = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const stored = () => client.getQueryData<WorkbookRowWindow>(KEY)!.data.map((r) => Object.fromEntries(Object.entries(r.cells).map(([k, c]) => [k, c.value])));

beforeEach(() => {
  vi.useFakeTimers();
  changes.mockReset().mockImplementation(open);
  client = new QueryClient();
  client.setQueryData(KEY, page([1, 2]));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useLiveCells", () => {
  it("waits for a rows window's cursor, then writes changes into the loaded rows and carries on from the new one", async () => {
    const view = renderHook((props: { from?: string }) => useLiveCells("wb", props.from), { wrapper, initialProps: {} });
    await later();
    expect(changes).not.toHaveBeenCalled();
    changes.mockResolvedValueOnce(
      answer("c1", { cells: [{ rowId: 1, columnId: "b", cell: cell("new") }, { rowId: 2, columnId: "a", cell: null }, { rowId: 99, columnId: "a", cell: cell("elsewhere") }] })
    );
    view.rerender({ from: "c0" });
    await later();
    expect(changes).toHaveBeenCalledWith("wb", "c0", 25, expect.any(AbortSignal));
    expect(stored()).toEqual([{ a: "old 1", b: "new" }, {}]);
    await later(GAP_MS);
    expect(changes).toHaveBeenLastCalledWith("wb", "c1", 25, expect.any(AbortSignal));
    // A newer cursor from another window doesn't start a second loop.
    view.rerender({ from: "c9" });
    await later(GAP_MS);
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it("applying the same change twice leaves the same rows", async () => {
    const same = { cells: [{ rowId: 1, columnId: "a", cell: cell("new") }] };
    changes.mockResolvedValueOnce(answer("c1", same)).mockResolvedValueOnce(answer("c2", same));
    follow();
    await later();
    await later(GAP_MS);
    expect(stored()).toEqual([{ a: "new" }, { a: "old 2" }]);
  });

  it("writes over a window that was still on its way", async () => {
    let deliver!: (value: WorkbookRowWindow) => void;
    let send!: (value: unknown) => void;
    changes.mockImplementationOnce(() => new Promise((resolve) => (send = resolve)));
    renderHook(
      () => {
        useQuery({ queryKey: KEY, queryFn: () => new Promise<WorkbookRowWindow>((resolve) => (deliver = resolve)), staleTime: 0 });
        useLiveCells("wb", "c0");
      },
      { wrapper }
    );
    await later();
    await act(async () => send(answer("c1", { cells: [{ rowId: 1, columnId: "a", cell: cell("new") }] })));
    await act(async () => deliver(page([1, 2])));
    await later();
    expect(stored()[0]).toEqual({ a: "new" });
  });

  it("reloads the rows when told to resynchronise", async () => {
    const invalidate = vi.spyOn(client, "invalidateQueries");
    changes.mockResolvedValueOnce(answer("c1", { resync: true }));
    follow();
    await later();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: rowsKey("wb") });
  });

  it("after losing the connection, asks again from the same place, waiting longer each time", async () => {
    changes.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new ApiError("slow down", 429)).mockResolvedValueOnce(answer("c1"));
    follow();
    await later();
    await later(RETRY_MS.first);
    expect(changes).toHaveBeenCalledTimes(2);
    await later(RETRY_MS.first);
    expect(changes).toHaveBeenCalledTimes(2);
    await later(RETRY_MS.first);
    expect(changes.mock.calls.map((c) => c[1])).toEqual(["c0", "c0", "c0"]);
  });

  it.each([403, 404])("stops for good on %s", async (status) => {
    changes.mockRejectedValueOnce(new ApiError("no", status));
    follow();
    await later();
    await later(RETRY_MS.longest * 2);
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it("asks nothing from a hidden tab, and catches up when it is shown", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    follow();
    await later(60_000);
    expect(changes).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await later();
    expect(changes).toHaveBeenCalledTimes(1);
    visibility.mockRestore();
  });

  it("drops the open request on leaving the workbook and starts again for the next", async () => {
    const view = follow();
    await later();
    const first = changes.mock.calls[0]![3] as AbortSignal;
    view.rerender({ id: "other", from: "x0" });
    await later();
    expect(first.aborted).toBe(true);
    expect(changes).toHaveBeenLastCalledWith("other", "x0", 25, expect.any(AbortSignal));
    view.unmount();
    expect((changes.mock.calls[1]![3] as AbortSignal).aborted).toBe(true);
  });
});
