import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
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

  for (const bad of ["101", "-", "-1", "5.5", "1e"]) {
    it(`rejects ${bad} inline`, () => {
      const onChange = vi.fn();
      render(<IcpForm value={EMPTY_ICP} onChange={onChange} />);
      fireEvent.change(screen.getByLabelText(LABEL), { target: { value: bad } });
      expect(screen.getByRole("alert").textContent).toMatch(/whole number between 0 and 100/);
      expect(onChange).not.toHaveBeenCalled();
    });
  }

  it("reports validity", () => {
    const onValidity = vi.fn();
    render(<IcpForm value={EMPTY_ICP} onChange={() => {}} onPhoneGateValidityChange={onValidity} />);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "150" } });
    expect(onValidity).toHaveBeenLastCalledWith(false);
    fireEvent.change(screen.getByLabelText(LABEL), { target: { value: "15" } });
    expect(onValidity).toHaveBeenLastCalledWith(true);
  });

  it("follows the prop when the parent value changes, without clobbering typing", () => {
    function Host({ initial }: { initial: number | null }) {
      const [v, setV] = useState(initial);
      return (
        <>
          <button onClick={() => setV(77)}>external</button>
          <IcpForm value={{ ...EMPTY_ICP, phoneScoreGate: v }} onChange={(n) => setV(n.phoneScoreGate ?? null)} />
        </>
      );
    }
    render(<Host initial={null} />);
    const input = screen.getByLabelText(LABEL) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "4" } });
    expect(input.value).toBe("4");
    fireEvent.change(input, { target: { value: "42" } });
    expect(input.value).toBe("42");
    fireEvent.click(screen.getByText("external"));
    expect(input.value).toBe("77");
  });
});
