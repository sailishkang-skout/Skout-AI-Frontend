import { describe, expect, it } from "vitest";
import { config } from "./middleware";

/** Whether the app's sign-in check runs for a path (without the /app base path), as Next reads the first matcher. */
const checked = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

describe("middleware matcher (WB2-115)", () => {
  it("serves the help walkthrough's video, captions and poster without a session", () => {
    for (const file of ["walkthrough.webm", "captions.vtt", "poster.png"]) expect(checked(`/guides/workbooks-v2/${file}`), file).toBe(false);
  });

  it("still checks the guide itself and every other video or caption file", () => {
    for (const path of ["/guides/workbooks-v2", "/guides/workbooks-v2/other.webm", "/guides/workbooks-v2/walkthrough.webm/more", "/recordings/call.webm", "/transcripts/call.vtt", "/dashboard"]) {
      expect(checked(path), path).toBe(true);
    }
  });
});
