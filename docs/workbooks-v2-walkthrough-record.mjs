// Records the Workbooks V2 walkthrough against a LOCAL stack with stand-in data providers and made-up people.
// See docs/workbooks-v2-walkthrough-video.md for the stack it needs. From the repository root:
//   WALKTHROUGH_EMAIL=… WALKTHROUGH_PASSWORD=… node docs/workbooks-v2-walkthrough-record.mjs <output dir>
// Writes walkthrough.webm, captions.vtt, transcript.json and poster.png. A caption is put up BEFORE the thing it
// describes happens, and the script stops if the run's numbers differ from what a caption says.
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

const base = process.env.WALKTHROUGH_URL ?? "http://127.0.0.1:3300/app";
const { WALKTHROUGH_EMAIL: email, WALKTHROUGH_PASSWORD: password } = process.env;
const out = path.resolve(process.argv[2] ?? "walkthrough-out");
const people = path.resolve(import.meta.dirname, "workbooks-v2-walkthrough-people.csv");
if (!/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base)) throw new Error("Record against a local stack only: never a shared or real workspace.");
if (!email || !password) throw new Error("Set WALKTHROUGH_EMAIL and WALKTHROUGH_PASSWORD for the local demo account.");
mkdirSync(out, { recursive: true });

const size = { width: 1280, height: 800 };
const browser = await chromium.launch();

// Sign in off camera.
const setup = await browser.newContext({ viewport: size });
const signIn = await setup.newPage();
await signIn.goto(`${base}/sign-in`);
await signIn.locator('input[type="email"]').fill(email);
await signIn.getByRole("button", { name: "Continue", exact: true }).click();
await signIn.locator('input[type="password"]').fill(password);
await signIn.getByRole("button", { name: /^(sign in|continue|log in)$/i }).click();
await signIn.waitForURL((u) => !u.pathname.includes("sign-in"), { timeout: 90_000 });
await signIn.waitForTimeout(3000);
const welcome = signIn.getByRole("button", { name: "Skip for now" });
if (await welcome.count()) await welcome.first().click();
await signIn.waitForTimeout(1500);
const state = await setup.storageState();
await setup.close();

const ctx = await browser.newContext({ viewport: size, storageState: state, recordVideo: { dir: out, size }, acceptDownloads: true, colorScheme: "light" });
const page = await ctx.newPage();
const t0 = Date.now();
const marks = [];
const hold = (ms) => page.waitForTimeout(ms);
/** Puts a caption up, and leaves time to start reading it before anything moves. */
const say = async (text, lead = 2200) => {
  marks.push({ at: (Date.now() - t0) / 1000, text });
  await hold(lead);
};
const button = (name, options) => page.getByRole("button", { name, ...options });

await page.goto(`${base}/enrichment`, { waitUntil: "domcontentloaded", timeout: 120_000 });
const tab = page.getByRole("link", { name: "Workbooks", exact: true }).last();
await tab.waitFor({ timeout: 60_000 });
await hold(1500);

// 1. Create a workbook
await say("Open Enrichment in the sidebar, then the Workbooks tab.", 3000);
await tab.click();
await button("New workbook").first().waitFor({ timeout: 60_000 });
await hold(1200);
await say("This workspace has no workbooks yet, so choose New workbook.", 3000);
await button("New workbook").first().click();
await hold(800);
await say("Give it a name and choose Create workbook. A workbook is a live spreadsheet.");
await page.getByRole("textbox").last().pressSequentially("Q1 prospects", { delay: 70 });
await hold(1500);
await button("Create workbook").click();
await button("Skip guide").waitFor({ timeout: 60_000 });
await hold(800);
await say("The first time, a short guide points at each button. You can follow it, or skip it.", 4500);
await button("Skip guide").click();
await hold(1000);

// 2. Upload a CSV
await say("Choose Add rows, then CSV file. Adding rows runs nothing and costs nothing.");
await button(/Add rows/).first().click();
await hold(2500);
await button("CSV file").click();
await hold(1200);
await page.locator('input[type="file"]').setInputFiles({ name: "people.csv", mimeType: "text/csv", buffer: (await import("node:fs")).readFileSync(people) });
await page.getByText("Map the columns").waitFor({ timeout: 30_000 });
await hold(500);
await say("Skout suggests where each column of the file goes, and you can change any of them.", 5500);
const none = page.getByLabel("None (import every row)");
await none.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
await hold(800);
await say("Under Skip duplicates by, you have to choose. This file has no email column, so choose None to import every row.", 4500);
await none.check();
await hold(2000);
await say("Then choose Import 8 rows.", 1800);
await button("Import 8 rows").click();
await page.getByText("8 rows were added to the workbook.").waitFor({ timeout: 60_000 });
await hold(800);
await say("The eight rows are now in the workbook.", 3000);
await button("Close panel").click();
await hold(1000);

// 3. Add a Find work email column
await say("Choose Add column, then Find work email under Enrichment.");
await button("Add column").first().click();
await hold(2800);
await button("Find work email").click();
const form = page.getByRole("dialog").last();
await page.getByText("Needs a LinkedIn URL, or a name and a company domain.").waitFor();
await page.getByText("Finding likely columns").waitFor({ state: "detached", timeout: 30_000 }).catch(() => {});
await hold(600);
await say("Skout matches the Full name and Company domain columns for you. Check them, then add the column.", 6000);
await say("Adding a column runs nothing and uses no credits.", 1500);
await form.getByRole("button", { name: "Add column" }).scrollIntoViewIfNeeded();
await hold(1500);
await form.getByRole("button", { name: "Add column" }).click();
await page.getByRole("dialog").last().waitFor({ state: "detached", timeout: 30_000 });
await hold(1500);

// 4. Run it
await say("Now choose Run, then All rows. Running is always your choice: adding rows or columns never starts it.", 3000);
await button(/^Run$/).first().click();
await hold(2500);
await button("All rows", { exact: true }).click();
await page.getByText("Most Data Credits this could cost").waitFor({ timeout: 60_000 });
await hold(500);
await say("Before anything starts, the preview shows how many rows will run, which are skipped and why, and the most Data Credits this could cost.", 8000);
await say("Data Credits are charged only when a value is found. Misses, errors and skipped rows are free.", 5500);
await say("Choose Start run. The run carries on in the background, and the cells fill in.", 3000);
await button("Start run").click();
await page.getByText(/8 of 8 rows processed/).waitFor({ timeout: 120_000 });
await hold(2000);
const summary = await page.locator("body").innerText();
for (const expected of ["6 found", "1 not found", "1 skipped", "0 errors", "6 of at most 7 Data Credits used"]) {
  if (!summary.includes(expected)) throw new Error(`The run does not match the captions: no "${expected}". Check the stand-in providers.`);
}
await say("The run is finished: 6 found, 1 not found, 1 skipped and no errors. Only the 6 found values were charged.", 7000);
await button("Close runs").click();
await hold(800);
await page.getByRole("heading", { name: "Rows" }).evaluate((el) => el.scrollIntoView({ block: "start", behavior: "smooth" }));
await hold(800);
await page.mouse.wheel(0, -120);
await hold(1000);

// 5. Look at the results
const canvas = page.locator('[data-testid="data-grid-canvas"]').first();
const box = await canvas.boundingBox();
const columnX = box.x + 740;
const clickCell = (row) => page.mouse.click(columnX, box.y + 56 + row * 44);
await page.screenshot({ path: path.join(out, "poster.png") });
await say("Each cell shows its result. Click a cell to see its details.", 3500);
const details = page.getByRole("complementary", { name: "Cell details" });
const open = async (row, ...expected) => {
  await clickCell(row);
  await details.waitFor({ timeout: 15_000 });
  const text = await details.innerText();
  for (const part of expected) if (!text.includes(part)) throw new Error(`Row ${row + 1} does not show "${part}": ${text}`);
};
await open(0, "Found", "Verified", "Skout data");
await say("A found email shows its value, a Verified badge, the confidence and the Data Credits charged.", 6500);
await say("Its source reads Skout data: Skout does not name its own sources.", 4500);
await button("Close cell details").click();
await hold(600);
await open(6, "Not found");
await say("A cell with nothing found says why, and costs nothing.", 6000);
await button("Close cell details").click();
await hold(600);
await open(7, "Needs input");
await say("A row with no company domain shows Needs input and says what is missing. It is not run, and nothing is charged.", 7000);
await button("Close cell details").click();
await hold(1000);

// 6. Export
await say("Last step: choose Export.", 2500);
await button("Export", { exact: true }).click();
await page.getByText("Which rows").waitFor();
await hold(500);
await say("Choose which rows to export, all, filtered or selected, and which columns. Then choose Export.", 7000);
const download = page.waitForEvent("download", { timeout: 60_000 });
await page.getByRole("dialog").getByRole("button", { name: "Export", exact: true }).click();
await download;
await page.getByText(/Exported 8 rows/).first().waitFor({ timeout: 60_000 });
await say("The CSV is saved, with the found emails in their own column. That is the whole flow: add rows, add a column, run, check the results, and export.", 8000);

const end = (Date.now() - t0) / 1000;
const video = page.video();
await ctx.close();
renameSync(await video.path(), path.join(out, "walkthrough.webm"));
await browser.close();

const time = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23);
const cues = marks.map((m, i) => `${i + 1}\n${time(m.at)} --> ${time(marks[i + 1]?.at ?? end)}\n${m.text}\n`);
writeFileSync(path.join(out, "captions.vtt"), `WEBVTT\n\n${cues.join("\n")}`);
writeFileSync(path.join(out, "transcript.json"), JSON.stringify(marks.map((m) => m.text), null, 2));
console.log(`recorded ${end.toFixed(1)} s, ${marks.length} captions, into ${out}`);
