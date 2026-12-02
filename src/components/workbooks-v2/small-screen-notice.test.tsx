import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkbooksV2Layout from "@/app/(dashboard)/enrichment/workbooks-v2/layout";
import { NARROW_QUERY, SMALL_SCREEN_NOTICE, SmallScreenNotice } from "./small-screen-notice";

/** A window whose width can be changed, answering the media query as a browser would. */
let width = 1440;
const listeners = new Set<() => void>();
const maxWidth = Number(NARROW_QUERY.match(/[\d.]+(?=px)/)![0]);
const resize = (next: number) =>
  act(() => {
    width = next;
    listeners.forEach((listener) => listener());
  });

describe("small-screen notice", () => {
  beforeEach(() => {
    width = 1440;
    listeners.clear();
    vi.stubGlobal("matchMedia", (query: string) => {
      expect(query).toBe(NARROW_QUERY);
      return {
        get matches() {
          return width <= maxWidth;
        },
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      };
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([320, 768, 1024, 1279, 1279.5])("shows at %spx, with the agreed words", (at) => {
    width = at;
    render(<SmallScreenNotice />);
    expect(screen.getByRole("note").textContent).toBe(SMALL_SCREEN_NOTICE);
    expect(SMALL_SCREEN_NOTICE).toBe("On screens narrower than 1280px, workbooks are view-only. You can look, search, filter, sort and export. To edit or run anything, use a wider window or screen.");
  });

  it.each([1280, 1281, 1440, 2560])("does not show at %spx", (at) => {
    width = at;
    render(<SmallScreenNotice />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("follows the window across the breakpoint without a reload", () => {
    render(<SmallScreenNotice />);
    expect(screen.queryByRole("note")).toBeNull();
    resize(1279);
    expect(screen.getByRole("note")).toBeTruthy();
    resize(1280);
    expect(screen.queryByRole("note")).toBeNull();
    resize(900);
    expect(screen.getByRole("note")).toBeTruthy();
  });

  it("blocks nothing: the page stays, nothing takes focus and there is nothing to dismiss", () => {
    width = 800;
    render(
      <WorkbooksV2Layout>
        <button type="button">Add rows</button>
      </WorkbooksV2Layout>
    );
    const note = screen.getByRole("note");
    expect(note.querySelector("button, a, input")).toBeNull();
    expect(screen.getByRole("button", { name: "Add rows" }).closest('[aria-hidden="true"], [inert]')).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(document.body);
    // Above the page, in its flow, so it hides nothing.
    expect(note.compareDocumentPosition(screen.getByRole("button")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(note.className).not.toMatch(/\b(fixed|absolute|sticky)\b/);
  });

  it("stops listening when it goes, and says nothing on the server or without media queries", () => {
    width = 800;
    const view = render(<SmallScreenNotice />);
    view.unmount();
    expect(listeners.size).toBe(0);
    expect(renderToString(<SmallScreenNotice />)).toBe("");
    vi.stubGlobal("matchMedia", undefined);
    render(<SmallScreenNotice />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
