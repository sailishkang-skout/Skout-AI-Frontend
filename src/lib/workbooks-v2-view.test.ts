import { describe, expect, it } from "vitest";
import { describeFilter, fromDraft, isArranged, isNarrowed, toDraft, viewChanged, type RowFilter } from "./workbooks-v2-view";
import { planUndo, UndoStack, UNDO_STEPS } from "./workbooks-v2-undo";
import { promptForEditing, promptForSaving, refOptions } from "./workbooks-v2-columns";
import type { WorkbookRow } from "./workbooks-v2-rows";

const columns = [
  { id: "n", name: "Name", type: "input", config: {} },
  { id: "h", name: "Size", type: "input", config: { dataType: "number" as const } },
  { id: "d", name: "Since", type: "input", config: { dataType: "date" as const } },
  { id: "x", name: "Active", type: "input", config: { dataType: "checkbox" as const } },
];
const draft = (field: string, op: string, value = "", values: string[] = []) => ({ field, op, value, values });

describe("filters", () => {
  it("reads values as the column holds them", () => {
    expect(fromDraft(draft("h", "gt", "1,500"), columns)).toEqual({ filter: { type: "value", columnId: "h", op: "gt", value: 1500 } });
    expect(fromDraft(draft("x", "equals", "false"), columns)).toEqual({ filter: { type: "value", columnId: "x", op: "equals", value: false } });
    expect(fromDraft(draft("d", "lt", "2026-01-01"), columns)).toHaveProperty("filter.value", "2026-01-01");
    expect(fromDraft(draft("n", "is_empty"), columns)).toEqual({ filter: { type: "value", columnId: "n", op: "is_empty" } });
    expect(fromDraft(draft("state", "", "n", ["error"]), columns)).toEqual({ filter: { type: "state", columnId: "n", states: ["error"] } });
  });

  it("says what is wrong instead of sending it", () => {
    for (const bad of [draft("h", "gt", "many"), draft("d", "lt", "soon"), draft("n", "contains", "  "), draft("h", "contains", "1"), draft("source", ""), draft("state", ""), draft("gone", "equals", "1")]) {
      expect(fromDraft(bad, columns)).toHaveProperty("problem");
    }
  });

  it("describes a filter in words and round-trips it", () => {
    const filter: RowFilter = { type: "value", columnId: "h", op: "gte", value: 10 };
    expect(describeFilter(filter, columns)).toBe("Size is at least “10”");
    expect(describeFilter({ type: "source", sources: ["csv", "paste"] }, columns)).toBe("Source is CSV or Pasted");
    expect(fromDraft(toDraft(filter), columns)).toEqual({ filter });
  });

  it("tells narrowing from sorting, and a changed view from a saved one", () => {
    const sorted = { filters: [], sorts: [{ columnId: "n", direction: "asc" as const }], search: "  " };
    expect([isArranged(sorted), isNarrowed(sorted)]).toEqual([true, false]);
    const view = { filters: [], sorts: [], hiddenColumns: ["a", "b"] };
    expect(viewChanged({ ...view, hiddenColumns: ["b", "a"] }, view)).toBe(false);
    expect(viewChanged({ ...view, sorts: sorted.sorts }, view)).toBe(true);
  });
});

const row = (id: number, cells: Record<string, unknown>) => ({ id, prospectId: null, source: { type: "manual" }, cells: Object.fromEntries(Object.entries(cells).map(([k, value]) => [k, { value }])) }) as unknown as WorkbookRow;

describe("undo", () => {
  const step = { label: "an edit", rows: [], cells: [{ rowId: 1, columnId: "n", before: "a", after: "b" }, { rowId: 2, columnId: "n", before: null, after: "c" }] };

  it("puts back only cells that still hold what was written", () => {
    const rows = new Map([[1, row(1, { n: "b" })], [2, row(2, { n: "changed by someone" })]]);
    expect(planUndo(step, (id) => rows.get(id))).toEqual({ edits: [{ rowId: 1, cells: { n: "a" } }], remove: [], kept: 1 });
    expect(planUndo(step, () => undefined)).toEqual({ edits: [], remove: [], kept: 2 });
  });

  it("keeps a made row that has gained anything since", () => {
    const made = { label: "adding a row", cells: [], rows: [{ rowId: 3, cells: { n: "x" } }] };
    expect(planUndo(made, () => row(3, { n: "x" })).remove).toEqual([3]);
    expect(planUndo(made, () => row(3, { n: "x", found: "result" }))).toMatchObject({ remove: [], kept: 1 });
  });

  it(`keeps ${UNDO_STEPS} steps and ignores an edit that changed nothing`, () => {
    const stack = new UndoStack();
    stack.push({ label: "nothing", rows: [], cells: [{ rowId: 1, columnId: "n", before: "a", after: "a" }] });
    expect(stack.count()).toBe(0);
    for (let i = 0; i < 25; i++) stack.push({ label: String(i), rows: [], cells: step.cells });
    expect(stack.count()).toBe(UNDO_STEPS);
    expect(stack.pop()?.label).toBe("24");
  });
});

describe("column references", () => {
  const options = refOptions([
    { id: "a1", name: "Name", type: "input", config: {} },
    { id: "a2", name: "name", type: "input", config: {} },
    { id: "a3", name: "Fit", type: "ai", config: { output: { type: "fields", fields: [{ name: "score" }] } } },
    { id: "a4", name: "Push", type: "action", config: {} },
  ]);

  it("tells columns with one name apart, lists fields, and leaves actions out", () => {
    expect(options.map((o) => o.token)).toEqual(["Name", "name (2)", "Fit.score"]);
  });

  it("turns a stored prompt into names and back", () => {
    const stored = "{{a1}} and {{a2}} scored {{a3.score}}";
    const shown = promptForEditing(stored, options);
    expect(shown).toBe("«Name» and «name (2)» scored «Fit.score»");
    expect(promptForSaving(shown, options)).toEqual({ prompt: stored });
    expect(promptForEditing("{{gone}}", options)).toBe("«removed column»");
    for (const bad of ["{{a1}}", "«Other»", "half «Name"]) expect(promptForSaving(bad, options)).toHaveProperty("problem");
  });
});
