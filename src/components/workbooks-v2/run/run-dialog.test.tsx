import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { RunPreview } from "@/lib/workbooks-v2-runs";
import { answerWith, fakeApi, newClient, sent, type Routes } from "../test-api";
import { RunDialog, type RunChoice } from "./run-dialog";

vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useAuthReady: () => true }));

const W = "/api/v1/workbooks-v2/w1/runs";
const column = { id: "c1", name: "Work email", type: "enrichment", operation: "find_email", config: {} };
const preview = (over: Partial<RunPreview> = {}, rows: Partial<RunPreview["rows"]> = {}): RunPreview => ({
  columnId: "c1",
  scope: "all",
  rows: { selected: 100, toRun: 80, waiting: 0, fromCache: 5, rerun: 0, skipped: { missingInput: 7, condition: 4, suppressed: 3, maxCredits: 0, alreadyFilled: 1, ineligible: 0 }, ...rows },
  missingInputs: [{ reason: "Needs: company domain", rows: 7 }],
  dataCredits: { max: 160, typical: 90, available: 500 },
  aiActions: { expected: 0, available: 0, premium: { expected: 0, available: 0 } },
  requiresConfirmation: false,
  sourcesAvailable: true,
  previewToken: "a".repeat(64),
  ...over,
});
const run = { id: "r1", columnId: "c1", status: "queued" };
const onStarted = vi.fn();
let routes: Routes;

function show(initial: Partial<RunChoice> = {}, col = column) {
  render(
    <QueryClientProvider client={newClient()}>
      <RunDialog workbookId="w1" column={col} initial={{ columnId: col.id, scope: "all", rowIds: null, ...initial }} onStarted={onStarted} onClose={() => {}} />
    </QueryClientProvider>
  );
}
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const click = (name: string | RegExp) => act(async () => void fireEvent.click(button(name)));
const loaded = () => screen.findByLabelText("Rows");
const figure = (label: string) => screen.getByText(label).nextSibling?.textContent;

describe("Run preview and start", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routes = { [`POST ${W}/preview`]: () => ({ data: preview() }), [`POST ${W}`]: () => ({ data: run }) };
    answerWith(routes);
  });
  afterEach(() => cleanup());

  it("shows the API's own numbers, and what is free, before anything can start", async () => {
    show();
    expect(screen.getByRole("status").textContent).toContain("Working out");
    await loaded();
    expect(sent("POST", `${W}/preview`)).toEqual([{ columnId: "c1", scope: "all" }]);
    expect([figure("Rows that will run"), figure("Skipped: condition not met"), figure("Skipped: missing inputs"), figure("Skipped: suppressed or opted out"), figure("Skipped: already filled")]).toEqual(["80", "4", "7", "3", "1"]);
    expect([figure("Most Data Credits this could cost"), figure("Typical, from recent results"), figure("Your Data Credit balance")]).toEqual(["160", "90", "500"]);
    expect(screen.getByRole("list", { name: "Why rows are skipped" }).textContent).toContain("Needs a company domain — add a Company domain column or map one in column settings. (7 rows)");
    expect(document.body.textContent).toContain("Misses, errors, skipped rows and values reused from your Skout data are free");
    expect(screen.queryByText("AI actions used")).toBeNull();
    expect(sent("POST", W)).toEqual([]);
  });

  it("names each reason for skipping once, when an action's confirmation lists it again", async () => {
    const missing = { reason: "Needs: company domain", rows: 7 };
    routes[`POST ${W}/preview`] = () => ({ data: preview({ missingInputs: [missing], confirmation: { required: false, summary: "Add 80 prospects to \"Targets\".", rows: 80, exact: true, skipped: [{ code: "needs_identity", ...missing }, { code: "already_in_list", reason: "Skipped: already in the list", rows: 2 }], token: "t" } as never }) });
    show();
    await loaded();
    const items = Array.from(screen.getByRole("list", { name: "Why rows are skipped" }).querySelectorAll("li")).map((li) => li.textContent);
    expect(items).toHaveLength(2);
    expect(items.filter((t) => t?.includes("Needs a company domain"))).toHaveLength(1);
  });

  it("offers the five scopes, asks again for each, and sends the ticked rows only for “Selected rows”", async () => {
    show({ rowIds: [4, 9] });
    await loaded();
    const choices = Array.from((screen.getByLabelText("Which rows") as HTMLSelectElement).options).map((o) => o.text);
    expect(choices).toEqual(["All rows", "Rows where this column is empty", "Rows that failed", "Selected rows (2)", "First 10 rows"]);
    for (const scope of ["empty", "failed", "first10", "selected"]) {
      await act(async () => void fireEvent.change(screen.getByLabelText("Which rows"), { target: { value: scope } }));
      await loaded();
    }
    expect(sent("POST", `${W}/preview`).map((b) => [b.scope, b.rowIds])).toEqual([["all", undefined], ["empty", undefined], ["failed", undefined], ["first10", undefined], ["selected", [4, 9]]]);
  });

  it("has no “Selected rows” without ticked rows", async () => {
    show();
    await loaded();
    expect(screen.queryByRole("option", { name: /Selected rows/ })).toBeNull();
  });

  it("starts with the preview's token, once, however often the button is pressed", async () => {
    let release!: (value: unknown) => void;
    routes[`POST ${W}`] = () => new Promise((r) => (release = r));
    show();
    await loaded();
    fireEvent.click(button("Start run"));
    fireEvent.click(button("Starting…"));
    await act(async () => release({ data: run }));
    expect(sent("POST", W)).toEqual([{ columnId: "c1", scope: "all", previewToken: "a".repeat(64) }]);
    expect(onStarted).toHaveBeenCalledWith(run);
  });

  it("asks before running filled cells again", async () => {
    routes[`POST ${W}/preview`] = () => ({ data: preview({ requiresConfirmation: true }, { rerun: 12 }) });
    show();
    await loaded();
    expect(button("Start run").disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /12 cells already have a value/ }));
    await click("Start run");
    expect(sent("POST", W)[0]).toMatchObject({ confirmOverwrite: true });
  });

  it("needs an action's large run confirmed, and sends its confirmation token", async () => {
    routes[`POST ${W}/preview`] = () => ({ data: preview({ dataCredits: { max: 0, typical: 0, available: 0 }, confirmation: { required: true, summary: "Enrol 4,210 people in “Founders”", rows: 4210, exact: true, skipped: [], token: "t".repeat(40) } }) });
    show({}, { ...column, type: "action", operation: "add_to_sequence" });
    await loaded();
    expect(button("Start run").disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Enrol 4,210 people/ }));
    await click("Start run");
    expect(sent("POST", W)[0]).toMatchObject({ confirmationToken: "t".repeat(40) });
    expect(document.body.textContent).toContain("Actions are free");
  });

  it("keeps AI usage apart from Data Credits", async () => {
    routes[`POST ${W}/preview`] = () => ({ data: preview({ dataCredits: { max: 0, typical: 0, available: 3 }, aiActions: { expected: 80, available: 200, premium: { expected: 80, available: 90 } } }) });
    show({}, { ...column, type: "ai", operation: null } as never);
    await loaded();
    expect([figure("AI actions used"), figure("Premium AI actions for web research"), figure("Premium AI actions left")]).toEqual(["80", "80", "90"]);
    expect(screen.queryByText("Your Data Credit balance")).toBeNull();
    expect(document.body.textContent).toContain("not Data Credits");
  });

  it("starts nothing on a short balance unless the person chooses a partial run", async () => {
    routes[`POST ${W}/preview`] = () => ({ data: preview({ dataCredits: { max: 160, typical: 90, available: 40 } }) });
    show();
    await loaded();
    expect(screen.getByRole("alert").textContent).toContain("Your balance of 40 Data Credits doesn’t cover");
    expect(screen.queryByRole("button", { name: "Start run" })).toBeNull();
    expect(screen.getByRole("link", { name: "Buy credits" }).getAttribute("href")).toBe("/settings/workspace");
    expect(sent("POST", W)).toEqual([]);
    await click("Run as many rows as the balance covers");
    expect(sent("POST", W)[0]).toMatchObject({ allowPartial: true });
  });

  it("shows the new preview when the one confirmed is out of date, and starts only after another confirmation", async () => {
    let attempts = 0;
    routes[`POST ${W}/preview`] = () => ({ data: preview({ requiresConfirmation: true }, { rerun: 1 }) });
    routes[`POST ${W}`] = () => {
      if (++attempts === 1) throw new ApiError("stale", 409, { code: "PREVIEW_STALE", details: { preview: preview({ requiresConfirmation: true, previewToken: "b".repeat(64) }, { rerun: 2, toRun: 81 }) } });
      return { data: run };
    };
    show();
    await loaded();
    fireEvent.click(screen.getByRole("checkbox"));
    await click("Start run");
    expect(document.body.textContent).toContain("nothing was started");
    await waitFor(() => expect(figure("Rows that will run")).toBe("81"));
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    expect(button("Start run").disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    await click("Start run");
    expect(sent("POST", W)[1]).toMatchObject({ previewToken: "b".repeat(64) });
  });

  it.each([
    ["no row can run", preview({}, { toRun: 0, fromCache: 0 }), "No row can run"],
    ["no source is set up", preview({ sourcesAvailable: false }), "No data source is available"],
  ])("cannot start when %s", async (_why, answer, words) => {
    routes[`POST ${W}/preview`] = () => ({ data: answer });
    show();
    await loaded();
    expect(document.body.textContent).toContain(words);
    expect(button("Start run").disabled).toBe(true);
  });

  it("says why the preview failed, and who may run", async () => {
    routes[`POST ${W}/preview`] = () => {
      throw new ApiError("no", 403, { details: { requiredPermission: "enrichment.run" } });
    };
    show();
    expect((await screen.findByRole("alert", {}, { timeout: 5_000 })).textContent).toContain("You don’t have permission to run columns. Ask a workspace owner or admin");
    expect(button("Start run").disabled).toBe(true);
  });

  it("reports a run that is already under way", async () => {
    routes[`POST ${W}`] = () => {
      throw new ApiError("This column already has a run.", 409, { code: "RUN_ALREADY_ACTIVE", message: "This column already has a run." });
    };
    show();
    await loaded();
    await click("Start run");
    expect(document.body.textContent).toContain("already has a run");
    expect(onStarted).not.toHaveBeenCalled();
  });
});

describe("Confirming a large action (WB2-065, WB2-066)", () => {
  const webhook = { ...column, type: "action", operation: "send_to_webhook" };
  const free = { dataCredits: { max: 0, typical: 0, available: 0 } };
  const confirmation = (token: string | undefined, rows = 101) => ({
    required: true,
    summary: `Send ${rows} rows to the configured webhook.`,
    rows,
    exact: true,
    skipped: [{ code: "suppressed", reason: "Skipped: this person is suppressed or opted out", rows: 4 }],
    ...(token ? { token } : {}),
  });
  const large = (token: string | undefined, previewToken = "a", rows = 101) => preview({ ...free, actionTarget: "https://hooks.example.com:8443", previewToken: previewToken.repeat(64), confirmation: confirmation(token, rows) }, { toRun: rows });
  const tick = () => fireEvent.click(screen.getByRole("checkbox", { name: /to the configured webhook/ }));
  const ticked = () => (screen.getByRole("checkbox", { name: /to the configured webhook/ }) as HTMLInputElement).checked;
  const tokens = () => (sent("POST", W) as Array<{ confirmationToken?: string }>).map((b) => b.confirmationToken);
  let issued: number;

  beforeEach(() => {
    vi.clearAllMocks();
    issued = 0;
    // As the API does: each preview asked for carries a new token.
    routes = { [`POST ${W}/preview`]: () => ({ data: large(`token-${++issued}`.padEnd(43, "x")) }), [`POST ${W}`]: () => ({ data: run }) };
    answerWith(routes);
  });
  afterEach(() => cleanup());

  it("shows where the rows go, what will happen and what is skipped, and starts only once ticked", async () => {
    show({}, webhook);
    await loaded();
    expect(screen.getByText("https://hooks.example.com:8443").parentElement!.textContent).toContain("Rows are sent to");
    expect(screen.getByLabelText("Why rows are skipped").textContent).toContain("suppressed or opted out");
    expect(button("Start run").disabled).toBe(true);
    expect(sent("POST", W)).toEqual([]);
    tick();
    await click("Start run");
    expect(tokens()).toEqual(["token-1".padEnd(43, "x")]);
  });

  it("shows a destination only for a webhook", async () => {
    routes[`POST ${W}/preview`] = () => ({ data: preview({ ...free, actionTarget: "Q1 Founders" }) });
    show({}, { ...column, type: "action", operation: "add_to_list" });
    await loaded();
    expect(document.body.textContent).not.toContain("Rows are sent to");
  });

  it.each([
    ["CONFIRMATION_EXPIRED", 422, "had expired, or a newer preview replaced it, so nothing was started"],
    ["CONFIRMATION_INVALID", 422, "wasn’t accepted, so nothing was started"],
    ["CONFIRMATION_STALE", 409, "Something changed since this preview, so nothing was started"],
    ["CONFIRMATION_REQUIRED", 422, "has to be confirmed, so nothing was started"],
    ["CONFIRMATION_USED", 409, "had already started a run, so nothing new was started. Open Runs"],
  ])("on %s says so, asks for a new preview, and sends nothing until it is confirmed", async (code, status, words) => {
    let attempts = 0;
    routes[`POST ${W}`] = () => {
      if (++attempts === 1) throw new ApiError("refused", status, { code });
      return { data: run };
    };
    show({}, webhook);
    await loaded();
    tick();
    await click("Start run");
    await waitFor(() => expect(document.body.textContent).toContain(words));
    await waitFor(() => expect(issued).toBe(2));
    await loaded();
    await waitFor(() => expect(ticked()).toBe(false));
    expect(button("Start run").disabled).toBe(true);
    expect(sent("POST", W)).toHaveLength(1);
    tick();
    await click("Start run");
    expect(tokens()).toEqual(["token-1".padEnd(43, "x"), "token-2".padEnd(43, "x")]);
  });

  it("does not confirm against the preview inside a refusal, which has no token, but asks for one", async () => {
    let attempts = 0;
    routes[`POST ${W}`] = () => {
      if (++attempts === 1) throw new ApiError("stale", 409, { code: "PREVIEW_STALE", details: { preview: large(undefined, "b", 120) } });
      return { data: run };
    };
    show({}, webhook);
    await loaded();
    tick();
    await click("Start run");
    await waitFor(() => expect(issued).toBe(2));
    await loaded();
    tick();
    await click("Start run");
    expect(tokens()).toEqual(["token-1".padEnd(43, "x"), "token-2".padEnd(43, "x")]);
    expect(onStarted).toHaveBeenCalledTimes(1);
  });

  it("cannot be started while the preview asks for a confirmation it gave no token for", async () => {
    routes[`POST ${W}/preview`] = () => ({ data: large(undefined) });
    show({}, webhook);
    await loaded();
    tick();
    expect(button("Start run").disabled).toBe(true);
  });

  it("takes the tick away when a different preview arrives", async () => {
    const client = newClient();
    render(
      <QueryClientProvider client={client}>
        <RunDialog workbookId="w1" column={webhook} initial={{ columnId: webhook.id, scope: "all", rowIds: null }} onStarted={onStarted} onClose={() => {}} />
      </QueryClientProvider>
    );
    await loaded();
    tick();
    expect(button("Start run").disabled).toBe(false);
    await act(() => client.refetchQueries());
    await loaded();
    await waitFor(() => expect(ticked()).toBe(false));
    expect(button("Start run").disabled).toBe(true);
  });
});
