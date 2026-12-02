import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { Combobox } from "./combobox";
import { Dialog } from "./dialog";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as never;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => cleanup());

const OPTIONS = [
  { value: "1", label: "Ada Lovelace", detail: "ada@example.com" },
  { value: "2", label: "Grace Hopper", detail: "grace@example.com" },
];

function Picker({ onSearch }: { onSearch?: (q: string) => void }) {
  const [value, setValue] = useState("");
  return <Combobox aria-label="Person" value={value} onChange={setValue} options={OPTIONS} onSearch={onSearch} />;
}

describe("Combobox", () => {
  it("filters by label or detail, and chooses with the keyboard", async () => {
    render(<Picker />);
    const trigger = screen.getByRole("combobox", { name: "Person" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const search = await screen.findByPlaceholderText("Search…");
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "grace@" } });
    await waitFor(() => expect(screen.queryByText("Ada Lovelace")).toBeNull());
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(trigger.textContent).toBe("Grace Hopper"));
    expect(screen.queryByPlaceholderText("Search…")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("leaves searching to the caller when asked, once typing pauses", async () => {
    const onSearch = vi.fn();
    render(<Picker onSearch={onSearch} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Person" }));
    const search = await screen.findByPlaceholderText("Search…");
    fireEvent.change(search, { target: { value: "g" } });
    fireEvent.change(search, { target: { value: "gr " } });
    await waitFor(() => expect(onSearch).toHaveBeenLastCalledWith("gr"));
    expect(onSearch).not.toHaveBeenCalledWith("g");
    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
  });

  it("chooses the first new result on Enter, and nothing while results are still coming", async () => {
    function Remote({ onPick }: { onPick: (id: string) => void }) {
      const [options, setOptions] = useState(OPTIONS);
      return <Combobox aria-label="Person" value="" onChange={onPick} options={options} onSearch={(q) => q && setOptions([{ value: "3", label: "Jana Harper", detail: "" }])} />;
    }
    const onPick = vi.fn();
    render(<Remote onPick={onPick} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Person" }));
    const search = await screen.findByPlaceholderText("Search…");
    fireEvent.change(search, { target: { value: "jana" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onPick).not.toHaveBeenCalled();
    await screen.findByText("Jana Harper");
    await waitFor(() => {
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onPick).toHaveBeenCalledWith("3", expect.objectContaining({ label: "Jana Harper" }));
    });
  });

  it("closes on Escape without closing the dialog it is in", async () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Rule">
        <Picker />
      </Dialog>
    );
    fireEvent.click(await screen.findByRole("combobox", { name: "Person" }));
    fireEvent.keyDown(await screen.findByPlaceholderText("Search…"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByPlaceholderText("Search…")).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
  });
});
