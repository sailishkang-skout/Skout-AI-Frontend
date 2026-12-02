import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resultCell } from "@/lib/workbooks-v2-cells";
import type { WorkbookCell, WorkbookRow } from "@/lib/workbooks-v2-rows";
import { CellPanel } from "./cell-panel";

const cell = (over: Partial<WorkbookCell> = {}): WorkbookCell => ({ value: "ann@acme.com", state: "found", foundVia: "skout", verification: "valid", confidence: 0.92, creditsCharged: 2, updatedAt: "2026-12-01T10:00:00Z", ...over });
const row = (c?: WorkbookCell, over: Partial<WorkbookRow> = {}): WorkbookRow => ({ id: 1, prospectId: null, source: { type: "csv" }, cells: c ? { e: c } : {}, ...over });
const onRetry = vi.fn();
function show(r: WorkbookRow, over: Partial<Parameters<typeof CellPanel>[0]> = {}) {
  render(<CellPanel row={r} rowNumber={3} column={{ id: "e", name: "Work email", type: "enrichment", config: {} }} providerNames={{ hunter: "Hunter.io" }} canRun retrying={false} onRetry={onRetry} onClose={() => {}} {...over} />);
  return screen.getByRole("complementary", { name: "Cell details" }).textContent!;
}

describe("cell display", () => {
  it.each([
    ["queued", "Queued", "pending"],
    ["running", "Running…", "pending"],
    ["not_found", "Not found", "muted"],
    ["skipped", "Skipped", "muted"],
    ["error", "Error", "invalid"],
    ["needs_input", "Needs input", "attention"],
  ])("shows a %s cell as “%s”", (state, text, tone) => {
    expect(resultCell(cell({ state, value: null }))).toMatchObject({ text, tone });
  });

  it("says what input is needed, keeps a value being run again, and badges a found one", () => {
    expect(resultCell(cell({ state: "needs_input", value: null, reason: "Needs: company domain" })).text).toBe("Needs: company domain");
    expect(resultCell(cell({ state: "queued" }))).toMatchObject({ text: "ann@acme.com", badge: "Queued" });
    expect(resultCell(cell())).toEqual({ text: "ann@acme.com", badge: "Verified" });
    expect(resultCell(cell({ verification: null })).badge).toBe("92% confidence");
    expect(resultCell(cell({ foundVia: "cache" })).badge).toBe("From your Skout data");
    expect(resultCell(undefined)).toEqual({ text: "" });
  });
});

describe("cell details", () => {
  afterEach(() => cleanup());

  it("shows value, state, how sure, credits, when and where from", () => {
    const text = show(row(cell()));
    for (const words of ["row 3", "ann@acme.com", "Found", "Verified", "92% confidence", "Credits charged2", "Dec 1, 2026", "Skout data"]) expect(text).toContain(words);
  });

  it("names only the workspace's own provider, and calls reused data its own", () => {
    expect(show(row(cell({ foundVia: "own_key:hunter" })))).toContain("Your own Hunter.io key");
    cleanup();
    // Disconnected since: named from what the cell records.
    expect(show(row(cell({ foundVia: "own_key:wiza" })))).toContain("Your own Wiza key");
    cleanup();
    expect(show(row(cell({ foundVia: "cache" })))).toContain("From your Skout data");
    cleanup();
    expect(show(row(cell({ foundVia: "some-managed-vendor" })))).not.toContain("some-managed-vendor");
  });

  it.each([
    [{ state: "not_found", errorCode: "no_match" }, "No result was found."],
    [{ state: "not_found", errorCode: "quality_rule" }, "none passed this column’s quality rule"],
    [{ state: "error", errorCode: "provider_error" }, "The data source couldn’t answer. Try this row again later."],
    [{ state: "skipped", errorCode: "condition" }, "doesn’t meet the column’s “Only run if” condition"],
    [{ state: "needs_input", errorCode: "needs_company_domain", reason: "Needs: company domain" }, "Needs a company domain — add a Company domain column or map one in column settings."],
    [{ state: "error", errorCode: "vendor_x_timeout" }, "Something went wrong with this row. Try it again."],
  ])("explains %o in plain words, never the raw code", (over, words) => {
    const text = show(row(cell({ value: null, ...over })));
    expect(text).toContain(words);
    if (over.errorCode.includes("_")) expect(text).not.toContain(over.errorCode);
  });

  it("retries through the run preview, only where a retry makes sense", () => {
    show(row(cell({ state: "error", value: null })));
    fireEvent.click(screen.getByRole("button", { name: "Retry this row" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    cleanup();
    show(row(cell()));
    expect(screen.getByRole("button", { name: "Run this row again" })).toBeTruthy();
    for (const [r, over] of [
      [row(cell({ state: "running" })), {}],
      [row(cell({ state: "error" }), { suppressed: true }), {}],
      [row(cell({ state: "error" })), { canRun: false }],
      [row(), {}],
    ] as const) {
      cleanup();
      show(r, over);
      expect(screen.queryByRole("button", { name: /Retry|again/ })).toBeNull();
    }
    cleanup();
    show(row(cell({ state: "error" })), { retrying: true });
    expect((screen.getByRole("button", { name: "Retry this row" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
