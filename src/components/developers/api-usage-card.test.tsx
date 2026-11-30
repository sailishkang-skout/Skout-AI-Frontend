import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeveloperUsage } from "@/lib/developer-api";
import { ApiUsageCard } from "./api-usage-card";
import { OTHER_SERIES, usageChartRows } from "./usage-chart";

const mockGetUsage = vi.fn();
const mockDownload = vi.fn();
vi.mock("@/lib/developer-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/developer-api")>()),
  useDeveloperApi: () => ({ getUsage: mockGetUsage, downloadUsageCsv: mockDownload }),
}));

const mockTrigger = vi.fn();
vi.mock("@/lib/import-prospects", () => ({ triggerBlobDownload: (...a: unknown[]) => mockTrigger(...a) }));

const NOW = new Date("2026-11-30T12:00:00.000Z");

const USAGE: DeveloperUsage = {
  credits: { balance: 1500, held: 20, available: 1480 },
  spent: { today: 8, this_month: 115 },
  daily: [
    { date: "2026-11-27", endpoint: "/people/search", requests: 1, credits: 7 },
    { date: "2026-11-30", endpoint: "/emails/find", requests: 1, credits: 0 },
    { date: "2026-11-30", endpoint: "/people/search", requests: 2, credits: 8 },
  ],
  recent: [
    {
      created_at: "2026-11-30T11:59:00.000Z",
      key: { id: "k1", name: "Prod key", masked_key: "sk_live_abc123_••••" },
      method: "POST",
      endpoint: "/people/search",
      status: 200,
      error_code: null,
      credits: 5,
      request_id: "req_1",
    },
    {
      created_at: "2026-11-30T11:58:00.000Z",
      key: null,
      method: "POST",
      endpoint: "/emails/find",
      status: 402,
      error_code: "insufficient_credits",
      credits: 0,
      request_id: "req_2",
    },
  ],
  prices: { "people.lookup": 1, "contacts.email_find": 3 },
};

function renderCard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ApiUsageCard />
    </QueryClientProvider>
  );
}

describe("usageChartRows (PAPI-083)", () => {
  it("returns one row per UTC day for 30 days, oldest first, with empty days at zero", () => {
    const { rows, series } = usageChartRows(USAGE.daily, "requests", NOW);
    expect(rows).toHaveLength(30);
    expect(rows[0]!.date).toBe("2026-11-01");
    expect(rows[29]).toMatchObject({ date: "2026-11-30", "/people/search": 2, "/emails/find": 1 });
    expect(rows.find((r) => r.date === "2026-11-28")).toMatchObject({ "/people/search": 0 });
    expect(series).toEqual(["/people/search", "/emails/find"]);
  });

  it("charts credits, leaving out endpoints that cost nothing", () => {
    const { rows, series } = usageChartRows(USAGE.daily, "credits", NOW);
    expect(series).toEqual(["/people/search"]);
    expect(rows[26]).toMatchObject({ date: "2026-11-27", "/people/search": 7 });
  });

  it("folds endpoints beyond the busiest five into Other", () => {
    const daily = Array.from({ length: 8 }, (_, i) => ({ date: "2026-11-30", endpoint: `/e${i}`, requests: 10 - i, credits: 0 }));
    const { rows, series } = usageChartRows(daily, "requests", NOW);
    expect(series).toEqual(["/e0", "/e1", "/e2", "/e3", "/e4", OTHER_SERIES]);
    expect(rows[29]![OTHER_SERIES]).toBe(5 + 4 + 3);
  });

  it("ignores rows outside the window, so they never reach the legend", () => {
    const { rows, series } = usageChartRows([{ date: "2026-10-01", endpoint: "/old", requests: 9, credits: 9 }], "requests", NOW);
    expect(series).toEqual([]);
    expect(rows).toHaveLength(30);
  });
});

describe("ApiUsageCard (PAPI-083)", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("shows balance, spend, recent requests and the price list", async () => {
    mockGetUsage.mockResolvedValue({ data: USAGE });
    renderCard();
    expect(await screen.findByText("1,500")).toBeTruthy();
    expect(screen.getByText("1,480")).toBeTruthy();
    expect(screen.getByText("20 held for running calls")).toBeTruthy();
    expect(screen.getByText("115")).toBeTruthy();

    const recent = within(screen.getByRole("region", { name: "Recent requests" }));
    expect(recent.getByText("Prod key")).toBeTruthy();
    expect(recent.getByText("sk_live_abc123_••••")).toBeTruthy();
    expect(recent.getByText("insufficient_credits")).toBeTruthy();
    expect(recent.getByText("Deleted key")).toBeTruthy();

    const prices = within(screen.getByRole("region", { name: "Price list" }));
    expect(prices.getByText("Person lookup")).toBeTruthy();
    expect(prices.getByText("3 credits")).toBeTruthy();
    expect(prices.getByText("1 credit")).toBeTruthy();
  });

  it("says when there's no usage yet", async () => {
    mockGetUsage.mockResolvedValue({ data: { ...USAGE, daily: [], recent: [] } });
    renderCard();
    expect(await screen.findByTestId("usage-chart-empty")).toBeTruthy();
    expect(screen.getByText("No requests yet.")).toBeTruthy();
  });

  it("downloads the CSV", async () => {
    mockGetUsage.mockResolvedValue({ data: USAGE });
    const blob = new Blob(["time\n"], { type: "text/csv" });
    mockDownload.mockResolvedValue(blob);
    renderCard();
    await screen.findByText("1,500");
    fireEvent.click(screen.getByRole("button", { name: /Export CSV/ }));
    await waitFor(() => expect(mockTrigger).toHaveBeenCalledWith(blob, expect.stringMatching(/^skout-api-usage-\d{4}-\d{2}-\d{2}\.csv$/)));
  });

  it("shows an error when usage can't load", async () => {
    mockGetUsage.mockRejectedValue(new Error("boom"));
    renderCard();
    expect(await screen.findByText(/Could not load API usage/)).toBeTruthy();
  });
});
