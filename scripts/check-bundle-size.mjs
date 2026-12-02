// Run after `next build`: prints the gzipped JavaScript each page loads up front and fails when a
// page goes over budget. Raise a budget deliberately, in the change that needs it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const MAX_PAGE_KB = 300;
// Pages already above the default when this check was added, held at their size then so they
// cannot grow further unnoticed. Bring them under 300 KB and remove them from this list.
const PAGE_BUDGET_KB = {
  "/settings/developers": 350,
  "/enrichment/workbooks-v2/[id]": 310,
};
const budget = (page) => PAGE_BUDGET_KB[page] ?? MAX_PAGE_KB;

const dir = ".next";
const manifestPath = join(dir, "app-build-manifest.json");
if (!existsSync(manifestPath)) {
  console.error("No production build found. Run `pnpm build` first.");
  process.exit(1);
}
const { pages } = JSON.parse(readFileSync(manifestPath, "utf8"));
const sizes = new Map();
const gzipKb = (file) => {
  if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(join(dir, file))).length / 1024);
  return sizes.get(file);
};
const rows = Object.entries(pages)
  .filter(([page]) => page.endsWith("/page"))
  .map(([page, files]) => ({
    page: page.replace(/\/\([^)]+\)/g, "").replace(/\/page$/, "") || "/",
    kb: [...new Set(files)].filter((f) => f.endsWith(".js")).reduce((sum, f) => sum + gzipKb(f), 0),
  }))
  .sort((a, b) => b.kb - a.kb);

console.log(`Largest pages (gzipped JS, budget ${MAX_PAGE_KB} KB):`);
for (const { page, kb } of rows.slice(0, 15)) console.log(`${kb.toFixed(0).padStart(6)} KB  ${page}`);
const over = rows.filter((r) => r.kb > budget(r.page));
if (over.length) {
  console.error(`\n${over.length} page(s) over budget: ${over.map((r) => r.page).join(", ")}`);
  process.exit(1);
}
