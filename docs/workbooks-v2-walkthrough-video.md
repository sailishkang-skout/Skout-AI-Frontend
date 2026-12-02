# Workbooks V2 walkthrough video (WB2-115)

The video, its captions and the transcript are in `public/guides/workbooks-v2/` and shown on the guide at `/guides/workbooks-v2`. The repo has no video hosting or publishing workflow, so the files are served with the app like the other static assets. If the team prefers a video host, upload `walkthrough.webm` and `captions.vtt` there and point `WALKTHROUGH_VIDEO` in `src/lib/workbooks-v2-walkthrough.ts` at it.

| File | What |
|---|---|
| `walkthrough.webm` | Screen recording of the main flow, 1280×800, about two minutes, no audio |
| `captions.vtt` | English captions (WebVTT), one cue per step |
| `poster.png` | The still shown before play |
| `src/lib/workbooks-v2-walkthrough.ts` | The transcript, which a test keeps identical to the captions |

## What it shows

Create a workbook, upload a CSV, add a Find work email column, read the cost preview, run it, open cells to see Found / Not found / Needs input, and export. All data is made up (`docs/workbooks-v2-walkthrough-people.csv`); the data sources were local stand-ins, so no real provider, key, customer or credit was involved. The screen shows only "Skout data", never a provider name.

## Making it again (after the screens change)

The recording is a script, `docs/workbooks-v2-walkthrough-record.mjs`, so a new take is repeatable instead of a manual capture.

1. Run the frontend against a local API with Workbooks V2 on for a fresh demo workspace, 5,000 credits, finished onboarding, and stand-in data providers that answer Find work email and email verification with made-up addresses (one domain that finds nothing, one row without a domain).
2. Sign in as the demo user and run `node docs/workbooks-v2-walkthrough-record.mjs <output dir>` (needs `@playwright/test`). Change the selectors in it if a button was renamed.
3. Check every frame: no real names, emails, keys or provider names. Copy the `.webm` to `public/guides/workbooks-v2/walkthrough.webm`, regenerate `captions.vtt` from `marks.json` (each caption lasts until the next starts) and update the transcript.
4. `npx vitest run src/lib/guide-content.workbooks-v2.test.ts` must pass.

## Known limits

No narration audio (captions and transcript carry the words). Re-record whenever the toolbar, Add column, Run preview, cell details or Export dialog change in a way a viewer would notice.
