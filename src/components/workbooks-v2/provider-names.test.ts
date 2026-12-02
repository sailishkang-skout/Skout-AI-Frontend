import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Skout's managed data providers must never be named in the Workbooks V2 screens (nothing they could appear in on
 * screen or in a request is written here). The names are read from the shared list used elsewhere for the same rule;
 * Apollo, HubSpot and other services a workspace connects with its own account are not managed providers.
 */
const MANAGED = ["prospeo", "hunter", "datagma", "dropcontact", "findymail", "leadmagic", "zerobounce", "millionverifier", "bouncer", "peopledatalabs", "people data labs", "clearbit", "lusha", "contactout", "snov", "rocketreach", "wiza", "openrouter"];

const roots = ["src/components/workbooks-v2", "src/app/(dashboard)/enrichment/workbooks-v2", "src/lib"];
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    // Forward slashes on every OS, so the src/lib filter below also works on Windows.
    return statSync(path).isDirectory() ? files(path) : [path.replace(/\\/g, "/")];
  });
const sources = roots
  .flatMap(files)
  .filter((path) => /\.(ts|tsx|json)$/.test(path) && !/\.test\.tsx?$/.test(path))
  .filter((path) => !path.startsWith("src/lib") || /workbook/.test(path));

describe("managed provider names", () => {
  it("appear in no Workbooks V2 screen, request or message", () => {
    expect(sources.length).toBeGreaterThan(40);
    const found = sources.flatMap((path) => {
      const text = readFileSync(path, "utf8").toLowerCase();
      return MANAGED.filter((name) => new RegExp(`\\b${name}\\b`).test(text)).map((name) => `${path}: ${name}`);
    });
    expect(found).toEqual([]);
  });
});
