import { APP_BASE_PATH } from "@/lib/app-url";
import type { GuideVideo } from "@/lib/guide-content";

/**
 * The Workbooks V2 walkthrough video (WB2-115): a recording of the main flow, about two and a half minutes with no sound, with captions and this
 * transcript. The files are in public/guides/workbooks-v2/. The transcript must say what captions.vtt says, cue for
 * cue (a test checks), so the two cannot drift. Re-record after a change to the screens it shows: see
 * docs/workbooks-v2-walkthrough-video.md.
 */
export const WALKTHROUGH_TRANSCRIPT: string[] = [
  "Open Enrichment in the sidebar, then the Workbooks tab.",
  "This workspace has no workbooks yet, so choose New workbook.",
  "Give it a name and choose Create workbook. A workbook is a live spreadsheet.",
  "The first time, a short guide points at each button. You can follow it, or skip it.",
  "Choose Add rows, then CSV file. Adding rows runs nothing and costs nothing.",
  "Skout suggests where each column of the file goes, and you can change any of them.",
  "Under Skip duplicates by, you have to choose. This file has no email column, so choose None to import every row.",
  "Then choose Import 8 rows.",
  "The eight rows are now in the workbook.",
  "Choose Add column, then Find work email under Enrichment.",
  "Skout matches the Full name and Company domain columns for you. Check them, then add the column.",
  "Adding a column runs nothing and uses no credits.",
  "Now choose Run, then All rows. Running is always your choice: adding rows or columns never starts it.",
  "Before anything starts, the preview shows how many rows will run, which are skipped and why, and the most Data Credits this could cost.",
  "Data Credits are charged only when a value is found. Misses, errors and skipped rows are free.",
  "Choose Start run. The run carries on in the background, and the cells fill in.",
  "The run is finished: 6 found, 1 not found, 1 skipped and no errors. Only the 6 found values were charged.",
  "Each cell shows its result. Click a cell to see its details.",
  "A found email shows its value, a Verified badge, the confidence and the Data Credits charged.",
  "Its source reads Skout data: Skout does not name its own sources.",
  "A cell with nothing found says why, and costs nothing.",
  "A row with no company domain shows Needs input and says what is missing. It is not run, and nothing is charged.",
  "Last step: choose Export.",
  "Choose which rows to export, all, filtered or selected, and which columns. Then choose Export.",
  "The CSV is saved, with the found emails in their own column. That is the whole flow: add rows, add a column, run, check the results, and export.",
];

export const WALKTHROUGH_VIDEO: GuideVideo = {
  src: `${APP_BASE_PATH}/guides/workbooks-v2/walkthrough.webm`,
  captions: `${APP_BASE_PATH}/guides/workbooks-v2/captions.vtt`,
  poster: `${APP_BASE_PATH}/guides/workbooks-v2/poster.png`,
  transcript: WALKTHROUGH_TRANSCRIPT,
};
