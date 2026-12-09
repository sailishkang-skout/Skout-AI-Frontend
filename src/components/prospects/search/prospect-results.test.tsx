import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProspectResults } from "./prospect-results";
import type { ProspectSummary } from "@/types/api";

vi.mock("@/components/signals/signal-badges", () => ({ SignalBadges: () => null }));
vi.mock("@/components/prospects/field-evidence-badge", () => ({ FieldEvidenceBadge: () => null }));

afterEach(() => cleanup());

const p = { prospectId: "p1", fullName: "Ada Lovelace", recordType: "person" } as unknown as ProspectSummary;

function setup(view: "table" | "cards", state: object) {
  const onRevealAnyway = vi.fn();
  render(
    <ProspectResults
      view={view}
      results={[p]}
      selected={new Set()}
      onToggleSelect={() => {}}
      enriched={{ p1: state }}
      scoreOf={() => 20}
      icpReady
      onEnrich={() => {}}
      onScore={() => {}}
      onReveal={() => {}}
      onRevealAnyway={onRevealAnyway}
      onOpen={() => {}}
    />
  );
  return onRevealAnyway;
}

describe("gated phone", () => {
  for (const view of ["table", "cards"] as const) {
    it(`shows message and reveal-anyway button (${view})`, () => {
      const onRevealAnyway = setup(view, { phoneGate: { leadScore: 20, gate: 30 } });
      expect(screen.getByText("Fit score 20 must be above 30 for a phone lookup")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /Reveal anyway · 1 credit/ }));
      expect(onRevealAnyway).toHaveBeenCalledWith(p);
    });
  }

  it("shows a plain reason without a button when there is no gate", () => {
    setup("table", { phoneSkipReason: "Full name is required for phone lookup" });
    expect(screen.getByText("Full name is required for phone lookup")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Reveal anyway/ })).toBeNull();
  });

  for (const view of ["table", "cards"] as const) {
    it(`shows a lookup-failed note after a failed phone reveal (${view})`, () => {
      setup(view, { phoneFailed: true });
      expect(screen.getByText("Lookup failed, try again")).toBeTruthy();
      expect(screen.getByRole("button", { name: /Get phone/ })).toBeTruthy();
    });
  }

  it("shows the failed note under Reveal anyway too", () => {
    setup("table", { phoneGate: { leadScore: 20, gate: 30 }, phoneFailed: true });
    expect(screen.getByText("Lookup failed, try again")).toBeTruthy();
  });
});
