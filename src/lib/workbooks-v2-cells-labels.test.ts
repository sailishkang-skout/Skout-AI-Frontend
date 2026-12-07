import { describe, expect, it } from "vitest";
import { VERIFICATION } from "./workbooks-v2-grid";

describe("what a cell's badge says", () => {
  it("has plain words for every verification the API stores, AI answers included", () => {
    for (const status of ["valid", "catch_all", "risky", "unknown", "unverified", "invalid", "model_only", "web_research"]) {
      expect(VERIFICATION[status], status).toBeTruthy();
      expect(VERIFICATION[status], status).not.toMatch(/_/);
    }
  });
});
