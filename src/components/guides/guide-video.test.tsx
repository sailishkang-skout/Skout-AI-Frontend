import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WALKTHROUGH_VIDEO } from "@/lib/workbooks-v2-walkthrough";
import { GuideVideoPlayer } from "./guide-video";

afterEach(cleanup);

describe("GuideVideoPlayer (WB2-115)", () => {
  it("shows the video with captions on, and every transcript line", () => {
    const { container } = render(<GuideVideoPlayer video={WALKTHROUGH_VIDEO} />);
    expect(screen.getByLabelText("Workbooks V2 walkthrough").getAttribute("poster")).toBe(WALKTHROUGH_VIDEO.poster);
    const track = container.querySelector("track")!;
    expect([track.getAttribute("kind"), track.getAttribute("src"), track.hasAttribute("default")]).toEqual(["captions", WALKTHROUGH_VIDEO.captions, true]);
    for (const line of WALKTHROUGH_VIDEO.transcript) expect(container.textContent).toContain(line);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("says so when the video can't be loaded, and keeps the transcript", () => {
    for (const element of ["source", "video"]) {
      const { container } = render(<GuideVideoPlayer video={WALKTHROUGH_VIDEO} />);
      fireEvent.error(container.querySelector(element)!);
      expect(screen.getByRole("status").textContent, element).toContain("The video couldn’t be loaded");
      expect(container.querySelector("details")).not.toBeNull();
      cleanup();
    }
  });
});
