import { describe, expect, it } from "vitest";
import { nudge } from "./popover";

describe("a toolbar panel", () => {
  it("stays where it opens when it fits, and moves onto the screen when it doesn't", () => {
    expect(nudge(100, 420, 1440)).toBe(0);
    expect(nudge(1300, 1620, 1440)).toBe(-188);
    expect(nudge(-60, 260, 1440)).toBe(68);
    // Wider than the room to its left: flush with the left edge.
    expect(nudge(50, 440, 390)).toBe(-42);
  });
});
