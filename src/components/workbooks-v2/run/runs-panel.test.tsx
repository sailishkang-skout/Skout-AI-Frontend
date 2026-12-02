import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { CREDITS_QUERY_KEY } from "@/lib/enrichment";
import type { WorkbookRun } from "@/lib/workbooks-v2-runs";
import { answerWith, fakeApi, newClient, sent, type Routes } from "../test-api";
import { RunsPanel } from "./runs-panel";
import { RUNS_POLL_MS, useRuns } from "./use-runs";

vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useAuthReady: () => true }));

const W = "/api/v1/workbooks-v2/w1/runs";
const columns = [{ id: "c1", name: "Work email", type: "enrichment", config: {} }];
const run = (over: Partial<WorkbookRun> = {}): WorkbookRun => ({
  id: "r1",
  columnId: "c1",
  scope: "all",
  status: "running",
  pauseReason: null,
  rows: 200,
  counts: { queued: 150, running: 5, found: 30, notFound: 12, skipped: 6, error: 2, cancelled: 0 },
  maxCredits: 400,
  creditsUsed: 60,
  aiActionsUsed: 0,
  createdAt: "2026-12-01T10:00:00Z",
  startedAt: "2026-12-01T10:00:01Z",
  finishedAt: null,
  ...over,
});
let held: WorkbookRun[];
let routes: Routes;

function Panel({ canRun = true }: { canRun?: boolean }) {
  return <RunsPanel runs={useRuns("w1")} columns={columns} canRun={canRun} onClose={() => {}} />;
}
function show(canRun = true) {
  render(
    <QueryClientProvider client={newClient()}>
      <Panel canRun={canRun} />
    </QueryClientProvider>
  );
}
const row = () => screen.findByRole("listitem", { name: "Work email run" });
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

describe("Runs panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    held = [run()];
    const to = (status: WorkbookRun["status"]) => () => {
      held = [run({ status })];
      return { data: held[0] };
    };
    routes = { [`GET ${W}`]: () => ({ data: held }), [`POST ${W}/r1/pause`]: to("paused"), [`POST ${W}/r1/resume`]: to("queued"), [`POST ${W}/r1/cancel`]: to("cancelled") };
    answerWith(routes);
  });
  afterEach(() => cleanup());

  it("shows each run's column, status, progress, counts, credits and start", async () => {
    show();
    const item = await row();
    for (const words of ["Running", "50 of 200 rows processed", "30 found", "12 not found", "6 skipped", "2 errors", "60 of at most 400 Data Credits used", "Started Dec 1, 2026"]) expect(item.textContent).toContain(words);
    expect(within(item).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
    expect(screen.getByText(/You can close this page/)).toBeTruthy();
  });

  it("pauses, resumes, and cancels only after asking", async () => {
    show();
    await row();
    await click("Pause");
    await screen.findByRole("button", { name: "Resume" });
    await click("Resume");
    await screen.findByRole("button", { name: "Pause" });
    await click("Cancel run");
    expect(screen.getByRole("dialog").textContent).toContain("Finished results are kept");
    expect(sent("POST", `${W}/r1/cancel`)).toHaveLength(0);
    await click("Cancel the run");
    expect((await row()).textContent).toContain("Cancelled");
    expect(screen.queryByRole("button", { name: /Pause|Resume|Cancel run/ })).toBeNull();
  });

  it("says why a run paused, such as a credit limit", async () => {
    held = [run({ status: "paused", pauseReason: "This workspace has reached its monthly Data Credit limit." })];
    show();
    expect((await row()).textContent).toContain("Paused: This workspace has reached its monthly Data Credit limit.");
  });

  it("follows progress without reloading, and says when it may be out of date", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      show();
      await row();
      held = [run({ counts: { ...run().counts, queued: 100, found: 80 } })];
      await act(async () => void (await vi.advanceTimersByTimeAsync(RUNS_POLL_MS + 50)));
      expect((await row()).textContent).toContain("100 of 200 rows processed");
      routes[`GET ${W}`] = () => {
        throw new ApiError("Unavailable.", 503);
      };
      await act(async () => void (await vi.advanceTimersByTimeAsync(RUNS_POLL_MS * 2)));
      expect((await screen.findByRole("alert")).textContent).toContain("Progress may be out of date.");
      expect((await row()).textContent).toContain("100 of 200 rows processed");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a change the API refused, and reads the run again", async () => {
    routes[`POST ${W}/r1/pause`] = () => {
      throw new ApiError("This run has already finished.", 409, { code: "RUN_STATE_CONFLICT", message: "This run has already finished." });
    };
    show();
    await row();
    await click("Pause");
    expect((await screen.findByRole("alert")).textContent).toContain("already finished");
    expect(sent("GET", W).length).toBeGreaterThan(1);
  });

  it("shows progress and no controls to someone who may not run", async () => {
    show(false);
    await row();
    expect(screen.queryByRole("button", { name: /Pause|Resume|Cancel run/ })).toBeNull();
  });

  it("says when nothing has run", async () => {
    held = [];
    show();
    expect(await screen.findByText("Nothing has been run in this workbook yet.")).toBeTruthy();
  });
});

describe("the credit balance while runs charge", () => {
  const balance = vi.fn(async () => ({ balance: 100 }));
  function Balance() {
    useQuery({ queryKey: CREDITS_QUERY_KEY, queryFn: balance });
    return null;
  }
  afterEach(() => cleanup());

  it("is read again when what the runs have used changes, and not otherwise", async () => {
    vi.clearAllMocks();
    let held = [run({ creditsUsed: 0 })];
    const answer = (status: WorkbookRun["status"], creditsUsed: number) => () => {
      held = [run({ status, creditsUsed })];
      return { data: held[0] };
    };
    answerWith({ [`GET ${W}`]: () => ({ data: held }), [`POST ${W}/r1/pause`]: answer("paused", 0), [`POST ${W}/r1/resume`]: answer("completed", 6) });
    render(
      <QueryClientProvider client={newClient()}>
        <Panel />
        <Balance />
      </QueryClientProvider>
    );
    await row();
    expect(balance).toHaveBeenCalledTimes(1);
    await click("Pause");
    await screen.findByRole("button", { name: "Resume" });
    expect(balance).toHaveBeenCalledTimes(1);
    await click("Resume");
    await vi.waitFor(() => expect(balance).toHaveBeenCalledTimes(2));
  });
});
