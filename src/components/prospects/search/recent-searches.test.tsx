import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecentSearches, type RecentSearchView } from "./recent-searches";

afterEach(() => cleanup());

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

function item(over: Partial<RecentSearchView> = {}): RecentSearchView {
  return {
    id: "r1",
    filters: { jobTitle: "CTO" },
    queryText: null,
    resultTotal: 42,
    lastRunAt: new Date(Date.now() - 2 * 24 * 3_600_000).toISOString(),
    rerunQuery: null,
    freeRerunUntil: hoursFromNow(24),
    label: "Job title: CTO",
    ...over,
  };
}

describe("RecentSearches", () => {
  it("shows label, result count and relative time", () => {
    render(<RecentSearches items={[item()]} onRun={() => {}} onRemove={() => {}} />);
    expect(screen.getByText("Job title: CTO")).toBeTruthy();
    expect(screen.getByText(/42 results/)).toBeTruthy();
    expect(screen.getByText(/2d ago/)).toBeTruthy();
  });

  it("shows the Free re-run tag only inside the window", () => {
    render(
      <RecentSearches
        items={[item({ id: "a" }), item({ id: "b", label: "old", freeRerunUntil: hoursFromNow(-1) }), item({ id: "c", label: "none", freeRerunUntil: null })]}
        onRun={() => {}}
        onRemove={() => {}}
      />
    );
    expect(screen.getAllByText("Free re-run")).toHaveLength(1);
  });

  it("never shows the Free tag for a row with a leftover query", () => {
    render(<RecentSearches items={[item({ rerunQuery: "fintech cto" })]} onRun={() => {}} onRemove={() => {}} />);
    expect(screen.queryByText("Free re-run")).toBeNull();
  });

  it("runs a row and removes it without running it", () => {
    const onRun = vi.fn();
    const onRemove = vi.fn();
    const it1 = item();
    render(<RecentSearches items={[it1]} onRun={onRun} onRemove={onRemove} />);
    fireEvent.click(screen.getByText("Job title: CTO"));
    expect(onRun).toHaveBeenCalledWith(it1);
    fireEvent.click(screen.getByRole("button", { name: /Remove recent search/ }));
    expect(onRemove).toHaveBeenCalledWith("r1");
    expect(onRun).toHaveBeenCalledTimes(1);
  });
});
