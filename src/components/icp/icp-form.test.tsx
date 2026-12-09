import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_ICP, IcpForm } from "./icp-form";

afterEach(() => cleanup());

const LABEL = "Minimum fit score for phone lookup";

describe("phone score gate input", () => {
  it("loads the existing value", () => {
    render(<IcpForm value={{ ...EMPTY_ICP, phoneScoreGate: 40 }} onChange={() => {}} />);
    expect((screen.getByLabelText(LABEL) as HTMLInputElement).value).toBe("40");
  });

  it("emits a number", () => {
    const onChange = vi.fn();
    render(<IcpForm value={EMPTY_ICP} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "30" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ phoneScoreGate: 30 }));
  });

  it("emits null when cleared", () => {
    const onChange = vi.fn();
    render(<IcpForm value={{ ...EMPTY_ICP, phoneScoreGate: 30 }} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "" } });
    expect(onChange.mock.lastCall![0].phoneScoreGate).toBeNull();
  });

  for (const bad of ["101", "-1", "5.5"]) {
    it(`rejects ${bad} inline`, () => {
      const onChange = vi.fn();
      render(<IcpForm value={EMPTY_ICP} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText(LABEL), { target: { value: bad } });
      expect(screen.getByRole("alert").textContent).toMatch(/whole number between 0 and 100/);
      expect(onChange).not.toHaveBeenCalled();
    });
  }
});
