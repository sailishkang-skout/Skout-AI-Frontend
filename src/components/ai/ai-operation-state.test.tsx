import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiOperationState, toAiOperationState } from "./ai-operation-state";

describe("AiOperationState", () => {
  afterEach(cleanup);

  it("maps backend statuses from every operation type onto the standard states", () => {
    expect(toAiOperationState("completed")).toBe("succeeded");
    expect(toAiOperationState("outcome_unknown")).toBe("ambiguous");
    expect(toAiOperationState("awaiting_approval")).toBe("awaiting_approval");
    expect(toAiOperationState("partial")).toBe("partial");
    expect(toAiOperationState("canceled")).toBe("cancelled");
    expect(toAiOperationState(undefined)).toBe("queued");
  });

  it("labels each state in words, and shows the current step only while running", () => {
    const { rerender } = render(<AiOperationState status="running" step="Scoring row 4 of 10" />);
    expect(screen.getByText("Running")).toBeTruthy();
    expect(screen.getByText(/Scoring row 4 of 10/)).toBeTruthy();
    rerender(<AiOperationState status="outcome_unknown" step="ignored" />);
    expect(screen.getByText("Needs a manual check")).toBeTruthy();
    expect(screen.queryByText(/ignored/)).toBeNull();
  });
});
