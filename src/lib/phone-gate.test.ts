import { describe, expect, it } from "vitest";
import { parsePhoneSkip } from "./phone-gate";

const base = { field: "phone", provider: "phone-gate", validationStatus: "skipped" };

describe("parsePhoneSkip", () => {
  it("returns the gate for a score-gated result", () => {
    expect(parsePhoneSkip({ ...base, valueJson: { reason: "r", leadScore: 20, gate: 30 } })).toEqual({
      phoneGate: { leadScore: 20, gate: 30 },
    });
  });
  it("returns the reason when there is no gate", () => {
    expect(parsePhoneSkip({ ...base, valueJson: { reason: "Full name is required for phone lookup" } })).toEqual({
      phoneSkipReason: "Full name is required for phone lookup",
    });
  });
  it("returns null for a normal phone result", () => {
    expect(parsePhoneSkip({ field: "phone", provider: "x", value: "+1", validationStatus: "valid" })).toBeNull();
    expect(parsePhoneSkip(undefined)).toBeNull();
  });
});
