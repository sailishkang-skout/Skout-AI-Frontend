// Records the Workbooks V2 main flow against a local stack with stand-in data providers and made-up people.
//   node record.mjs [videoDir]     writes <videoDir>/*.webm, captions.json (caption timings) and shots/
import { mkdirSync, writeFileSync } from "node:fs";
import { open, base } from "./lib.mjs";

const videoDir = process.argv[2];
const { browser, ctx, page, startedAt } = await open(videoDir ? { video: videoDir } : {});
mkdirSync("shots", { recursive: true });
const t0 = startedAt;
const marks = [];
/** A caption starts now and lasts until the next one. */
const say = (text) => marks.push({ at: (Date.now() - t0) / 1000, text });
const hold = (ms) => page.waitForTimeout(ms);
const shot = (name) => page.screenshot({ path: `shots/${name}.png` });

await page.goto(`${base}/enrichment/workbooks-v2`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.getByRole("button", { name: "New workbook" }).first().waitFor({ timeout: 60000 });

// 1. Create a workbook
say("Open Workbooks V2 from the sidebar. This workspace has no workbooks yet, so choose New workbook.");
await hold(3500);
await page.getByRole("button", { name: "New workbook" }).first().click();
await hold(1200);
say("Give it a name and choose Create workbook. A workbook is a live spreadsheet.");
await page.getByRole("textbox").first().pressSequentially("Q1 prospects", { delay: 70 });
await hold(2000);
await page.getByRole("button", { name: "Create workbook" }).click();
await page.getByRole("button", { name: /Add rows/ }).waitFor({ timeout: 60000 });
await shot("1-created");
await hold(3000);

// 2. Upload a CSV
say("Choose Add rows, then CSV file. Adding rows runs nothing and costs nothing.");
await page.getByRole("button", { name: /Add rows/ }).click();
await hold(2500);
await page.getByRole("button", { name: "CSV file" }).click();
await hold(1500);
await page.locator('input[type="file"]').setInputFiles("people.csv");
await page.getByText("Map the columns").waitFor({ timeout: 30000 });
await shot("2-mapping");
say("Pick the file. Skout suggests where each column goes, and you can change any of them.");
await hold(5500);
await page.getByLabel("None (import every row)").scrollIntoViewIfNeeded();
say("Choose how to find duplicates. This file has no email column, so import every row.");
await hold(1500);
await page.getByLabel("None (import every row)").check();
await hold(3500);
await page.getByRole("button", { name: "Import 8 rows" }).click();
await page.getByText("8 rows were added to the workbook.").waitFor({ timeout: 60000 });
await shot("2-imported");
say("The eight rows are now in the workbook.");
await hold(3000);

// 3. Add a Find work email column
await page.getByRole("button", { name: "Add column" }).scrollIntoViewIfNeeded();
say("Choose Add column, then Find work email under Enrichment.");
await hold(2500);
await page.getByRole("button", { name: "Add column" }).click();
await hold(2500);
await page.getByRole("button", { name: "Find work email" }).click();
await page.getByText("Needs a LinkedIn URL, or a name and a company domain.").waitFor();
await shot("3-column-form");
say("Skout has matched the Full name and Company domain columns for you. Adding a column runs nothing and uses no credits.");
await hold(6000);
await page.getByRole("dialog").last().getByRole("button", { name: "Add column" }).click();
await page.getByRole("dialog").last().waitFor({ state: "detached", timeout: 30000 });
await hold(1500);

// 4. Run it
say("Now choose Run. Running is always your choice: adding rows or columns never starts it.");
await page.getByRole("button", { name: /^Run$/ }).first().scrollIntoViewIfNeeded();
await hold(2500);
await page.getByRole("button", { name: /^Run/ }).first().click();
await hold(2500);
await page.getByRole("button", { name: "All rows", exact: true }).click();
await page.getByText("Most Data Credits this could cost").waitFor({ timeout: 60000 });
await shot("4-preview");
say("Before anything starts, the preview shows how many rows will run, which are skipped and why, and the most Data Credits this could cost.");
await hold(8000);
say("Data Credits are charged only when a value is found. Misses, errors and skipped rows are free.");
await hold(5000);
await page.getByRole("button", { name: "Start run" }).click();
await hold(1500);
say("Choose Start run. The cells fill in as the run works.");

// 5. Inspect the results
await page.waitForFunction(() => !/Running|Queued/.test(document.body.innerText) || document.body.innerText.includes("Completed"), null, { timeout: 120000 }).catch(() => {});
await hold(4000);
say("The run is finished: 6 found, 1 not found, 1 skipped and no errors. Only the 6 found values were charged.");
await shot("5-run-done");
await hold(6000);
await page.getByRole("button", { name: "Close runs" }).click();
await page.getByRole("button", { name: "Close panel" }).click().catch(() => {});
await hold(800);
await page.getByRole("heading", { name: "Rows" }).scrollIntoViewIfNeeded();
await page.mouse.wheel(0, 260);
await hold(1500);
await shot("5-grid");
const canvas = page.locator('[data-testid="data-grid-canvas"]').first();
const box = await canvas.boundingBox();
writeFileSync("canvas-box.json", JSON.stringify(box));
const cellAt = (col, row) => ({ x: col, y: box.y + 58 + row * 44 });
say("Each cell shows its result. Click a cell to see its details.");
await hold(3000);
const c1 = cellAt(1050, 0);
await page.mouse.click(c1.x, c1.y);
await hold(1500);
await shot("5-cell-found");
say("A found email shows its value, a Verified badge, the confidence and the Data Credits charged.");
await hold(7000);
await page.getByRole("button", { name: "Close cell details" }).click();
await hold(800);
const c7 = cellAt(1050, 6);
await page.mouse.click(c7.x, c7.y);
await hold(1500);
await shot("5-cell-notfound");
say("A cell with nothing found says why, and costs nothing.");
await hold(6000);
await page.getByRole("button", { name: "Close cell details" }).click();
await hold(800);
const c8 = cellAt(1050, 7);
await page.mouse.click(c8.x, c8.y);
await hold(1500);
await shot("5-cell-skipped");
say("A row with no company domain shows Needs input and says what is missing. It is not run, and nothing is charged.");
await hold(6000);
await page.getByRole("button", { name: "Close cell details" }).click();
await hold(1000);

// 6. Export
say("Last step: choose Export.");
await hold(2500);
await page.getByRole("button", { name: "Export", exact: true }).click();
await page.getByText("Which rows").waitFor();
await shot("6-export-dialog");
say("Choose which rows to export, all, filtered or selected, and which columns. Then choose Export.");
await hold(7000);
await page.getByRole("dialog").getByRole("button", { name: "Export", exact: true }).click();
await page.getByText(/Exported 8 rows|8 rows are ready/).first().waitFor({ timeout: 60000 });
await shot("6-exported");
say("The CSV is saved, with the found emails in their own column. That is the whole flow: add rows, add a column, run, check the results, and export.");
await hold(7000);
writeFileSync("marks.json", JSON.stringify({ marks, end: (Date.now() - t0) / 1000 }, null, 1));
const video = page.video();
await ctx.close();
if (video) console.log("VIDEO", await video.path(), "seconds", (Date.now() - t0) / 1000);
await browser.close();
