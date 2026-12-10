import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_CONTENT } from "./guide-content";
import { getGuide } from "./guides";
import { ACTIONS, FORMULAS, OFFERED_ENRICHMENTS } from "./workbooks-v2-columns";
import { STATE_LABEL } from "./workbooks-v2-cells";
import { SCOPES } from "./workbooks-v2-runs";
import { FULL_GRID_WIDTH } from "./screen-width";
import { prospectsNav } from "@/components/workspace/nav-config";

/**
 * WB2-115: the Workbooks V2 help text must describe the product that exists. It is built from the app's own lists, and
 * every other button or menu name it uses is looked up in the source, so renaming one breaks this test instead of
 * leaving the help wrong.
 */
const guide = GUIDE_CONTENT["workbooks-v2"];
const text = guide.sections.flatMap((s) => [s.title, s.description ?? "", ...(s.body ?? []), ...(s.steps ?? []), s.note ?? ""]).join("\n");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(tsx?|ts)$/.test(name) && !/\.test\./.test(name) ? [readFileSync(full, "utf8")] : [];
  });
}
const code = [...sources(path.join(__dirname, "../components/workbooks-v2")), ...sources(__dirname), ...sources(path.join(__dirname, "../components/workspace"))].join("\n");

describe("Workbooks V2 help guide", () => {
  it("is listed and has content", () => {
    expect(getGuide("workbooks-v2")).toMatchObject({ title: "Workbooks", relatedHref: "/enrichment/workbooks-v2" });
    expect(guide.sections.length).toBeGreaterThanOrEqual(8);
  });

  it("covers the whole flow in order, and the topics the ticket lists", () => {
    const titles = guide.sections.map((s) => s.title);
    for (const part of ["Create a workbook", "Add columns", "Run a column", "Check the results", "Data Credits", "Export", "goes wrong", "old workbooks"]) {
      expect(titles.some((t) => t.includes(part)), part).toBe(true);
    }
    for (const topic of ["cost", "Most Data Credits", "Needs input", "never name", "Filtered rows", "Selected rows", "Skipped"]) expect(text, topic).toContain(topic);
  });

  it("uses every column, run choice and cell state name the app has", () => {
    for (const item of [...OFFERED_ENRICHMENTS, ...ACTIONS, ...FORMULAS]) expect(text).toContain(item.label);
    // The help doesn't tell anyone to add a kind of column that isn't offered.
    for (const label of ["LinkedIn profile", "Company domain from name"]) expect(text).not.toContain(label);
    for (const scope of SCOPES) expect(text).toContain(scope.label);
    for (const label of Object.values(STATE_LABEL)) expect(text).toContain(label);
  });

  it("names only buttons and menu entries that exist in the app", () => {
    const names = [
      "Skip guide", "Column settings", "What changed in the conversion", "New workbook", "Create workbook", "Add rows", "CSV file", "Don’t import", "Skip duplicates by", "Add column", "Max credits per row",
      "Only run if", "Start run", "Run as many rows as the balance covers", "Most Data Credits this could cost", "Retry this row", "Run this row again",
      "Which rows", "Filtered rows", "Selected rows", "All rows", "Archived workbooks", "Export results", "Convert to new workbook", "Paste or type",
      "Lists and smart lists", "People from Prospect Search", "Apollo saved contacts", "Google Sheets", "Inbound webhook", "HubSpot or Pipedrive records",
      "Needs input", "Skipped: missing inputs", "Skipped: condition not met", "Skipped: suppressed or opted out", "Cancel run",
    ];
    for (const name of names) {
      expect(text.includes(name) || name === "Cancel run", `${name} is not in the guide`).toBe(true);
      expect(code.includes(name), `“${name}” is not in the app`).toBe(true);
    }
  });

  it("sends people to Workbooks the way the sidebar names it", () => {
    const tabs = prospectsNav.flatMap((g) => g.items).flatMap((i) => (i.label === "Enrichment" ? (i.children ?? []) : []));
    const label = (href: string) => tabs.find((t) => t.href === href)!.label;
    expect(text).toContain(`Open Enrichment in the sidebar, then the ${label("/enrichment/workbooks-v2")} tab.`);
    expect(text).toContain(`the ${label("/enrichment/workbooks")} tab`);
    expect(text).not.toContain("(beta)” in the sidebar");
    // Customers never see the internal name or "beta" (the page, the sidebar and the guide all say Workbooks).
    for (const internal of ["Workbooks V2", "V2", "beta"]) expect(text, internal).not.toContain(internal);
  });

  it("states the limits a new user meets", () => {
    // Old workbooks keep working, and are archived only where the workspace has its own grant (WB2-100).
    expect(text).toContain("Your earlier workbooks are on the Waterfall tab under Enrichment and keep working as before");
    expect(text).toContain("they become read-only instead: nothing in them can be run or edited");
    expect(text).not.toContain("keep working either way");
    expect(text).toContain(`narrower than ${FULL_GRID_WIDTH}px, workbooks are view-only`);
    expect(text).toContain("There are no automatic or scheduled runs");
    expect(text).toContain("“Running columns is not available yet”: nothing was started or charged");
    expect(text).toContain("Values found with your own key still use Data Credits");
    expect(text).toContain("sign in to download the file within 7 days");
  });

  it("never names a Skout-managed data provider", () => {
    const managed = ["email-intel", "emailintel", "hunter", "wiza", "millionverifier", "zerobounce", "neverbounce", "datagma", "kaspr", "lusha", "contactout", "cognism", "peopledatalabs", "people data labs", "pdl", "revenuebase", "explorium", "coresignal"];
    const all = JSON.stringify(guide).toLowerCase();
    for (const name of managed) expect(all, name).not.toContain(name);
  });

  it("states how Data Credits are charged in the same words as the run preview", () => {
    expect(text).toContain("Data Credits are charged only when a value is found. Misses, errors, skipped rows and values reused from your Skout data are free");
    expect(code).toContain("Data Credits are charged only when a value is found. Misses, errors, skipped rows and values reused from your Skout data are free");
  });
});

describe("Workbooks V2 walkthrough video", () => {
  const dir = path.join(__dirname, "../../public/guides/workbooks-v2");

  it("is linked from the guide with captions and a transcript, and its files exist", () => {
    expect(guide.video).toBeDefined();
    for (const file of ["walkthrough.webm", "captions.vtt", "poster.png"]) expect(statSync(path.join(dir, file)).size, file).toBeGreaterThan(1000);
    expect(guide.video!.src).toBe("/app/guides/workbooks-v2/walkthrough.webm");
    expect(guide.video!.captions).toBe("/app/guides/workbooks-v2/captions.vtt");
  });

  it("has a transcript that says what the captions say, cue for cue, in order", () => {
    const vtt = readFileSync(path.join(dir, "captions.vtt"), "utf8").replace(/\r\n/g, "\n");
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    const cues = vtt.split(/\n\n+/).slice(1).map((block) => block.split("\n").slice(2).join(" ").trim()).filter(Boolean);
    expect(cues).toEqual(guide.video!.transcript);
    const times = Array.from(vtt.matchAll(/(\d\d):(\d\d):(\d\d\.\d{3}) --> (\d\d):(\d\d):(\d\d\.\d{3})/g)).map((m) => [Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]), Number(m[4]) * 3600 + Number(m[5]) * 60 + Number(m[6])]);
    for (const [start, end] of times) expect(end).toBeGreaterThan(start!);
    for (let i = 1; i < times.length; i++) expect(times[i]![0]).toBeGreaterThanOrEqual(times[i - 1]![1]! - 0.001);
  });

  it("shows nothing it should not: no provider names, keys or real-looking addresses in the transcript", () => {
    const all = guide.video!.transcript.join(" ").toLowerCase();
    for (const word of ["hunter", "millionverifier", "api key", "apikey", "password", "@"]) expect(all, word).not.toContain(word);
  });
});
