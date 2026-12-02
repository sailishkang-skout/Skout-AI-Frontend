import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchField } from "./search-field";

describe("SearchField", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("reports only real changes, once typing pauses", () => {
    const onSearch = vi.fn();
    render(<SearchField onSearch={onSearch} placeholder="Search" />);
    const wait = () => act(() => void vi.advanceTimersByTime(1000));
    const type = (value: string) => fireEvent.change(screen.getByLabelText("Search"), { target: { value } });
    wait();
    expect(onSearch).not.toHaveBeenCalled();
    type("pri");
    type("priya ");
    wait();
    expect(onSearch.mock.calls).toEqual([["priya"]]);
    type("");
    wait();
    expect(onSearch).toHaveBeenLastCalledWith("");
  });
});
