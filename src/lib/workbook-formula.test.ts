import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateFormula, evaluateRow, type FormulaCell } from "./workbook-formula";
import vectors from "./workbook-formula.vectors.json";

/** The same cases the API runs against its copy (`@skout/shared`), so both give the same results (WB2-061). */
const cellsOf = (values: Record<string, unknown>) => new Map<string, FormulaCell>(Object.entries(values).map(([id, value]) => [id, { value }]));
const columns = new Set(vectors.columns);

describe("formulas in the browser", () => {
  it("run the API's engine, byte for byte: copy both files from the backend when it changes", () => {
    // Hash with LF endings, so a Windows checkout (core.autocrlf) gives the same result.
    const code = readFileSync(path.resolve(process.cwd(), "src/lib/workbook-formula.ts"), "utf8").replace(/\r\n/g, "\n");
    expect(createHash("sha256").update(code).digest("hex")).toBe(vectors.engineSha256);
  });

  it.each(vectors.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(evaluateFormula(c.config, cellsOf(c.cells), columns)).toEqual(c.expected);
  });

  it.each(vectors.rows.map((r) => [r.name, r] as const))("%s", (_name, r) => {
    expect(Object.fromEntries(evaluateRow(r.formulas, cellsOf(r.cells), columns))).toEqual(r.expected);
  });
});
