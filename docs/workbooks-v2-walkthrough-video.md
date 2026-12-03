# Workbooks V2 walkthrough video (WB2-115)

The video, its captions and the poster are in `public/guides/workbooks-v2/`, the transcript in `src/lib/workbooks-v2-walkthrough.ts`; they are shown on the guide at `/guides/workbooks-v2`.

| File | What |
|---|---|
| `walkthrough.webm` | Screen recording of the main flow, 1280×800, 2:29, 8.6 MB, no audio |
| `captions.vtt` | English captions (WebVTT), 25 cues, on by default |
| `poster.png` | The still shown before play: the finished results |
| `src/lib/workbooks-v2-walkthrough.ts` | The transcript, which a test keeps identical to the captions |

Recorded 3 December 2026 on `develop` (after the Ember redesign), replacing the first recording, which showed the earlier design and sidebar names that no longer exist, and whose captions ran behind the picture in places.

## What it shows

Enrichment → Workbooks, create a workbook, the first-use guide, upload a CSV, add a Find work email column, read the cost preview, run it, open a found, a not found and a needs-input cell, and export. All data is made up (`docs/workbooks-v2-walkthrough-people.csv`, `.example` domains); the data sources were local stand-ins, so no real provider, key, customer or credit was involved. Find rates in it mean nothing.

## No narration: decision

The PRD and the task ask for "a short video for the main flow", not for sound. The captions carry every word, the transcript says the same, and the guide says the video has no sound. For a video with no audio, WCAG 2.x criterion 1.2.1 asks for a text or audio alternative, which the transcript is meant to be. **Narration was not added.** If the product owner wants it, it needs a script approved from the captions, a recorded or licensed voice, and a new check of timing.

## Making it again (after the screens change)

1. Run the frontend, built for production, against a **local** API with a fresh demo account: Workbooks V2 on, workspace named "Demo workspace", a user name that is not an email address, 5,000 credits, onboarding finished.
2. Use stand-in data providers that return a made-up, verifiable address for the first six people in the CSV and nothing for the seventh (the eighth has no domain and is skipped). The backend's `apps/api/scripts/usability-session.ts` provides the API and stand-ins (backend PR #375); put the six people in the CSV it reads, without committing that change.
3. `WALKTHROUGH_EMAIL=… WALKTHROUGH_PASSWORD=… node docs/workbooks-v2-walkthrough-record.mjs <output dir>`. It refuses a non-local address and stops if the run's numbers differ from what the captions say.
4. Watch the whole recording: no real names, emails, keys or provider names; each caption appears before its action.
5. Copy `walkthrough.webm`, `captions.vtt` and `poster.png` to `public/guides/workbooks-v2/`, put `transcript.json` into `WALKTHROUGH_TRANSCRIPT`, and run `npx vitest run src/lib/guide-content.workbooks-v2.test.ts`.

## Delivery

The files are static assets of the app (no video host is set up or approved). The Docker image copies `public/`, and the paths include the `/app` base path. In a production build run locally they are served as `video/webm` (range requests supported), `text/vtt` and `image/png`, with `Cache-Control: public, max-age=0` and an ETag, so a repeat visit revalidates rather than downloads. About 1 MB is fetched before play.

All three files are **public** (no sign-in), so a take must never show anything that could not be shown to anyone. Only these names are left out of the sign-in check (`src/middleware.ts`).

Moving the video to a host would be worth it if the team wants adaptive quality, view statistics or a smaller repository (each new take adds its size to git history). None of that is needed to ship the guide.

## Known limits

- No audio (see above). Text in the video is small on a phone: use full screen, or the transcript.
- One language, one quality, one theme (light).
- Re-record whenever the sidebar, toolbar, import, Add column, Run preview, cell details or Export dialog change in a way a viewer would notice.
