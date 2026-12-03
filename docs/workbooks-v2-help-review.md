# Workbooks V2 help: release readiness review (WB2-115)

Written for: the product owner, the human reviewer who signs off, and reviewers of the pull request. 3 December 2026.

## Status

**Not complete. No person has signed off the guide or the new video yet**, and these changes have not been checked on the deployed environment. What follows is an engineering review by an AI assistant (Claude), checked against the code and a local production build. It does not replace the sign-off below.

Reviewed: frontend `develop` f8788f0, then 5351cd6 for the final checks, and backend `develop` 8d30196c, with local stand-in data providers and made-up people. 5351cd6 added a "Today" sidebar entry that the video, recorded just before, does not show; no step in it changes.

## Corrections to the guide

| Guide said | The product does | Now |
|---|---|---|
| Open "Workbooks V2 (beta)" in the sidebar | There is no such entry: **Enrichment**, then the **Workbooks** tab | corrected; a test ties the wording to the sidebar |
| "Your existing workbooks keep working either way" | Switching V2 on makes them **read-only** | corrected |
| (nothing) | Below 1280px workbooks are **view-only** | added |
| (nothing) | Where `NODE_ENV` is production, **including staging**, runs that use Data Credits answer "Running columns is not available yet" | added, without naming environments |
| (nothing) | No automatic or scheduled runs in V2 | added |
| For Find work email the address must be valid | That is the default and can be changed; for Verify email any definite answer, "invalid" included, is a found value | corrected |
| Own keys: named in cells | Values found with an own key **still use Data Credits**, at the own-key price | added |
| "Confirm the import" | The button is **Import N rows**; a duplicate rule must be chosen first | corrected |
| "Column settings", no way given | Run → the settings button beside the column | added |
| HubSpot "when HubSpot is connected" | Listed with CRM on; connecting comes after | corrected, with Apollo and Google Sheets |
| Large exports "emailed to you as a link" | The person signs in to download, within 7 days; exporting needs edit permission | added |
| Formula values get "a ’ in front" | An apostrophe (') | corrected |
| Errors | Missing: runs unavailable, greyed-out buttons, the run-what-the-balance-covers choice | added |
| Old workbooks | Missing: read-only, edit permission for export and conversion, erased people left out, conversion notes, current details on screen | added |

Checked and left as it was: creating a workbook, file limits, the five column groups, run choices, the cost preview and confirmation, pause, resume and cancel, owners and admins only for running, cell states and details, charging only for found values, hidden managed providers, export row choices and the 10,000-row limits.

How: wording against the source of both repositories; navigation, import, column form and settings, run, cell details, export, archive with a real conversion of a (never-run) old workbook, the view-only width and the settings pages in a browser. **From code only:** pause, resume and cancel, what members without run permission see, suppressed rows, the unavailable-run message, large exports and their email, resume after buying credits, CRM, Apollo, Google Sheets and webhook sources, AI columns and actions.

## Video

**Re-recorded.** The first recording was older than the redesign: a different look, sidebar entries that no longer exist ("Workbooks V2 (beta)", with "Workbooks" meaning the old screen), and captions behind the picture in places ("Choose Start run" appeared after the run had finished). The recording script also imported a helper that was never committed; it is now self-contained.

New take: 2:29, 25 captions, checked frame by frame at the start and end of each caption. Only made-up `.example` data, a "Demo workspace" and "Demo User" appear; no key, password or provider name. Narration: not added; see `workbooks-v2-walkthrough-video.md`.

## Accessibility

Fixed:

- Guide headings jumped from level 1 to level 3 (all guides): now level 2.
- Every guide tab was titled "Skout AI", the same as the tab it was opened from: now named after the guide.
- A video that failed to load said nothing: it now says so and points to the transcript.
- There was no way past the sidebar by keyboard (45 or more Tab presses to the video): **Skip to content** is now the first Tab stop, and the video is 4 presses away.
- On pages with section tabs the tab row's `scrollIntoView` moved the keyboard's starting point past that link: only the row is scrolled now.
- On a narrow screen the floating assistant button covered the guide's last line: there is now room to scroll clear.
- The guide now says the video has no sound.

Checked: Help is reached and opened by keyboard from the list and a workbook, and announces "opens in a new tab"; the video plays and pauses with Space; the transcript opens with Enter and equals the captions; axe-core found no violations on the guide, light or dark; no sideways scrolling from 320 to 1920px.

**Not checked:** a real screen reader (VoiceOver, NVDA), a physical phone, 200% zoom by hand. The automated scan does not look inside the video.

The skip link and the tab-row change apply to every signed-in page. Left as it is: at 320px the video is 238px wide (full screen and the transcript are there); the floating assistant button still floats over text while scrolling.

## Delivery

| Check | Result |
|---|---|
| Docker image built as CI builds it | contains all three files, identical to the repository |
| Standalone server assembled like the Docker image, signed in | all three files identical to the repository; `video/webm`, `text/vtt`, `image/png`; range requests; under `/app` only |
| Signed out, after the access change | video, captions and poster 200; the guide page still redirects to sign-in |
| Caching | `public, max-age=0` with ETag |
| Loading | about 1 MB before play; playing 1.6 s after pressing play on a simulated 1.6 Mbit/s link (new take) |
| Browsers | Chromium: full checks. WebKit and Firefox: the new video plays, shows captions and seeks, served from a test page rather than the app |
| Staging (`stg.skoutai.io`), without an account | poster served and identical to the **first** recording; video and captions redirect to sign-in |
| Staging, signed in | **not checked**: no test account was used |

**Access change.** The video and captions used to need a session while the poster did not. A lapsed session (a computer waking from sleep, say) broke playback until reload. Exactly those two files are now left out of the sign-in check, so **anyone with the address can fetch them**, as with the poster, including where the temporary access gate is on. They show made-up people and the beta's screens. Any other `.webm` or `.vtt` still needs a session (tested). The product owner asked for the remaining issues to be fixed on 3 December 2026.

## For the product owner

- Fixed: Settings → Data providers and the product tour said a value found with your own key "costs fewer Skout credits". With the default prices a found email costs 1 either way. They now say it is charged at your own-key price.
- Switching V2 on where runs are unavailable leaves a workspace able to run neither old nor new enrichment.

## Human sign-off (open)

| # | Check | Reviewer, date, result |
|---|---|---|
| 1 | Read the whole guide beside the product, as someone who has not used it | |
| 2 | Watch the video with captions; read the transcript | |
| 3 | Keyboard and a screen reader through Help → guide → video → transcript → back | |
| 4 | Narrow and wide windows, and one phone | |
| 5 | After deployment on staging: the video plays and captions show | |
| 6 | Accept "no narration" | |

## Completion

| Item | State | Evidence |
|---|---|---|
| Content corrected against the product | done | table above; guide tests |
| Video, captions, transcript | re-recorded and machine-checked | 25 of 25 captions shown at their times; frame review |
| Accessibility fixes and automated checks | done | tests; browser checks |
| Screen reader check | **not done** | |
| Production-like asset delivery | done locally | delivery table |
| Delivery on the deployed environment | **not checked** for this change; before it, only the old poster could be read | delivery table |
| Real-browser journeys | done on a local production build | 31 of 31 checks, plus narrow-screen and skip-link checks |
| Human review | **not done** | sign-off table |
| WB2-115 | **Not complete** | |
