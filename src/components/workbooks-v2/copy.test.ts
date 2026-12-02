import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENRICHMENTS } from "@/lib/workbooks-v2-columns";

/** WB2-080: the words people see in Workbooks (Workbooks PRD UX-1, UX-5). */
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
const isSource = (path: string) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !/test-api\.ts$/.test(path);
const v2 = [...files("src/components/workbooks-v2"), ...files("src/app/(dashboard)/enrichment/workbooks-v2"), ...files("src/lib").filter((p) => /workbooks-v2/.test(p))].filter(isSource);
/** Source without comments, which people don't see. */
const shown = (path: string) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("workbook wording", () => {
  const OLD = /quality guardrails|flexible columns?|execution runs?|\bactivat(e|ed|es|ion)\b/i;

  it("uses none of the old terms, in Workbooks V2 or on the old workbooks screen", () => {
    expect(v2.length).toBeGreaterThan(60);
    const old = shown("src/app/(dashboard)/enrichment/workbooks/page.tsx")
      // The names code uses for the old API are not wording.
      .replace(/\bactivate(\.mutate|\.isPending|\(workbook\.id\))|const activate\b|workbooksApi\.activate/g, "")
      .replace(/activationSnapshot|activatedAt/g, "");
    const found = [...v2.map((path) => [path, shown(path)] as const), ["the old workbooks screen", old] as const].flatMap(([path, text]) => (OLD.test(text) ? [`${path}: ${text.match(OLD)![0]}`] : []));
    expect(found).toEqual([]);
  });

  it("has every error go through the shared mapping", () => {
    expect(v2.filter((path) => /\bformatQueryError\b/.test(readFileSync(path, "utf8")))).toEqual([]);
  });

  it("keeps server text off the old screen and the connection cards, which use the same mapping", () => {
    const old = readFileSync("src/app/(dashboard)/enrichment/workbooks/page.tsx", "utf8");
    for (const path of ["src/app/(dashboard)/enrichment/workbooks/page.tsx", "src/components/settings/google-sheets-card.tsx", "src/app/(dashboard)/settings/data-providers/page.tsx"]) {
      expect(readFileSync(path, "utf8"), path).not.toMatch(/\bformatQueryError\b/);
    }
    // A stored reason is only ever shown translated.
    expect(old).not.toMatch(/[{=]\s*(run\.errorMessage|cell\.error)\s*(\?\?[^}]*)?\}/);
  });

  it("uses the agreed labels", () => {
    const all = v2.map(shown).join("\n");
    for (const label of ["Add rows", "Add column", "Only run if", "Max credits per row", "Column settings", "Runs"]) expect(all).toContain(label);
    expect(ENRICHMENTS.find((e) => e.operation === "find_email")!.label).toBe("Find work email");
  });
});
