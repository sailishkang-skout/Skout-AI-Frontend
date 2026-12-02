import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Pagination, useClientPage } from "./pagination";

afterEach(() => cleanup());

describe("Pagination", () => {
  it("is hidden when everything fits on one page", () => {
    const { container } = render(<Pagination page={0} pageSize={25} total={25} onPageChange={vi.fn()} />);
    expect(container.innerHTML).toBe("");
  });

  it("shows the range and moves between pages", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={4} pageSize={25} total={110} onPageChange={onPageChange} label="contacts" />);
    expect(screen.getByText("101–110 of 110 contacts")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("steps back when the current page no longer exists", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={4} pageSize={25} total={100} onPageChange={onPageChange} />);
    expect(onPageChange).toHaveBeenCalledWith(3);
  });
});

function Demo({ resetKey }: { resetKey: string }) {
  const rows = Array.from({ length: 5 }, (_, i) => `row ${i}`);
  const p = useClientPage(rows, 2, resetKey);
  return (
    <>
      {p.pageRows.map((r) => <p key={r}>{r}</p>)}
      <Pagination page={p.page} pageSize={p.pageSize} total={p.total} onPageChange={p.setPage} />
    </>
  );
}

describe("useClientPage", () => {
  it("reaches every row and resets when the filter changes", () => {
    const view = render(<Demo resetKey="a" />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("row 4")).toBeTruthy();
    view.rerender(<Demo resetKey="b" />);
    expect(screen.getByText("row 0")).toBeTruthy();
  });
});
