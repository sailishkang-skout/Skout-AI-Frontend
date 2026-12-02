import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedView } from "@/lib/workbooks-v2-view";
import { useWorkbookView } from "./use-workbook-view";

type Routes = Record<string, () => unknown>;
const stand = vi.hoisted(() => ({ routes: {} as Record<string, () => unknown>, calls: [] as string[] }));
const fakeApi = vi.hoisted(() => async (path: string, init?: { method?: string }) => {
  const key = `${init?.method ?? "GET"} ${path}`;
  stand.calls.push(key);
  return stand.routes[key]!();
});
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useAuthReady: () => true }));
const sent = (method: string, path: string) => stand.calls.filter((c) => c === `${method} ${path}`);

const V = "/api/v1/workbooks-v2/w1/views";
const view = (id: string, name: string, value: string): SavedView => ({ id, name, updatedAt: "2026-12-01T00:00:00Z", filters: [{ type: "value", columnId: "c1", op: "equals", value }], sorts: [], hiddenColumns: [] });
const original = view("v1", "Original", "Pune");
const columns: never[] = [];

/** The page keeps the chosen view in its address, which changes some time after it is asked to. */
function setUp() {
  const asked: Array<string | null> = [];
  let arrive: (next: string | null) => void = () => {};
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const hook = renderHook(
    () => {
      const [address, setAddress] = useState<string | null>("v1");
      arrive = setAddress;
      return useWorkbookView("w1", columns, address, (next) => void asked.push(next));
    },
    { wrapper: ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children) }
  );
  return { hook, asked, arrive: (next: string | null) => act(() => arrive(next)) };
}

describe("choosing a view while the address is still on its way", () => {
  let routes: Routes;
  beforeEach(() => {
    stand.calls.length = 0;
    routes = {
      [`GET ${V}`]: () => ({ data: [original] }),
      [`POST ${V}`]: () => ({ data: view("v2", "Copy", "Pune") }),
      [`PATCH ${V}/v2`]: () => ({ data: view("v2", "Renamed", "Pune") }),
      [`DELETE ${V}/v2`]: () => ({ data: { id: "v2" } }),
    };
    stand.routes = routes;
  });
  afterEach(() => cleanup());

  it("has the new view selected straight after saving it, so rename and delete act on it", async () => {
    const { hook, asked, arrive } = setUp();
    await waitFor(() => expect(hook.result.current.selected?.name).toBe("Original"));
    await act(() => hook.result.current.saveAs("Copy", "k1"));
    expect(asked).toEqual(["v2"]);
    expect(hook.result.current.selected?.name).toBe("Copy");
    await act(() => hook.result.current.rename("Renamed"));
    expect(sent("PATCH", `${V}/v2`)).toHaveLength(1);
    expect(sent("PATCH", `${V}/v1`)).toEqual([]);
    await act(() => hook.result.current.remove());
    expect(sent("DELETE", `${V}/v2`)).toHaveLength(1);
    expect(sent("DELETE", `${V}/v1`)).toEqual([]);
    await arrive(null);
    expect(hook.result.current.selected).toBeNull();
    expect(hook.result.current.query.filters).toEqual([]);
  });

  it("follows the address once it arrives, and when the person then chooses another view", async () => {
    const { hook, arrive } = setUp();
    await waitFor(() => expect(hook.result.current.selected?.name).toBe("Original"));
    await act(() => hook.result.current.saveAs("Copy", "k2"));
    await arrive("v2");
    expect(hook.result.current.selected?.name).toBe("Copy");
    await arrive("v1");
    await waitFor(() => expect(hook.result.current.selected?.name).toBe("Original"));
    await arrive(null);
    await waitFor(() => expect(hook.result.current.selected).toBeNull());
  });
});
