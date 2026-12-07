import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Dialog } from "./dialog";

function Page({ autoFocusField = false }: { autoFocusField?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Export
      </button>
      <a href="/elsewhere">Behind the dialog</a>
      <Dialog open={open} onClose={() => setOpen(false)} title="Export to CSV">
        <label>
          <input type="radio" name="scope" defaultChecked /> All rows
        </label>
        <input aria-label="File name" autoFocus={autoFocusField} />
        <button type="button" disabled>
          Not now
        </button>
        <button type="button">Go</button>
        <label>
          <input type="radio" name="scope" /> Filtered rows
        </label>
      </Dialog>
    </>
  );
}

const openIt = () => {
  const opener = screen.getByRole("button", { name: "Export" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};
const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey });

describe("Dialog keyboard focus", () => {
  afterEach(cleanup);

  it("moves focus into the dialog, and gives it back to what opened it", () => {
    render(<Page />);
    const opener = openIt();
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("keeps Tab inside, wrapping at both ends and skipping what Tab never stops at", () => {
    render(<Page />);
    openIt();
    const close = screen.getByRole("button", { name: "Close" });
    // The last stop is "Go": the other radio button of the group is not one of its own.
    const last = screen.getByRole("button", { name: "Go" });
    tab(true);
    expect(document.activeElement).toBe(last);
    tab();
    expect(document.activeElement).toBe(close);
    tab(true);
    expect(document.activeElement).toBe(last);
  });

  it("brings focus back when it has got behind the dialog", () => {
    render(<Page />);
    openIt();
    screen.getByRole("link", { name: "Behind the dialog", hidden: true }).focus();
    tab();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("keeps focus in the dialog when the button that had it is replaced", () => {
    function Replaced() {
      const [done, setDone] = useState(false);
      return (
        <Dialog open onClose={() => {}} title="Export to CSV">
          {done ? (
            <p>Preparing</p>
          ) : (
            <button type="button" onClick={() => setDone(true)}>
              Export now
            </button>
          )}
        </Dialog>
      );
    }
    render(<Replaced />);
    const submit = screen.getByRole("button", { name: "Export now" });
    submit.focus();
    fireEvent.click(submit);
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("leaves a field that asked for focus with it, and still returns to the opener", () => {
    render(<Page autoFocusField />);
    const opener = openIt();
    expect(document.activeElement).toBe(screen.getByLabelText("File name"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(opener);
  });
});
