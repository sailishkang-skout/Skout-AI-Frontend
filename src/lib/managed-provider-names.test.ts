import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { providerLabel } from "./enrichment-display";

/**
 * Workbooks SEC-3: a Skout-managed provider's name never reaches the browser, network payloads included. Next.js
 * downloads the code of linked pages ahead of time, so a table of names anywhere in the app arrives on Workbooks pages
 * too (found 3 December 2026: the old Enrichment page's script). Screens that name a provider take the name from the
 * API. Only the setup guide, rendered on the server, names a provider: the one whose own key a customer pastes in.
 */
const MANAGED = ["hunter", "datagma", "wiza", "kaspr", "lusha", "contactout", "cognism", "millionverifier", "zerobounce", "neverbounce", "peopledatalabs", "people data labs", "revenuebase", "explorium", "coresignal"];
const SERVER_ONLY = ["lib/guide-content.ts"];

const src = path.join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.(tsx?|json)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });

describe("managed provider names in the app's code", () => {
  it("are written in nothing the browser can download", () => {
    const found = files(src)
      .map((file) => ({ file: path.relative(src, file).replace(/\\/g, "/"), text: readFileSync(file, "utf8") }))
      .filter(({ file }) => !SERVER_ONLY.includes(file))
      .flatMap(({ file, text }) => MANAGED.filter((name) => new RegExp(`(?<![a-z])${name}(?![a-z])`, "i").test(text)).map((name) => `${file}: ${name}`));
    expect(found).toEqual([]);
  });

  it("are still shown, from the id the API sends, where an older screen names a source", () => {
    expect(providerLabel("someprovider")).toBe("Someprovider");
    expect(providerLabel("some-provider")).toBe("Some Provider");
    expect(providerLabel("internal_graph")).toBe("Internal cache");
    expect(providerLabel("pattern-gen")).toBe("Pattern guess");
    expect(providerLabel("phone-gate")).toBe("Score gate");
  });
});
