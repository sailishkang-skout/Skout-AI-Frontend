import { describe, expect, it } from "vitest";
import { EMPTY_FILTER_DRAFT } from "@/lib/search-constants";
import { mergeServerFilters } from "@/lib/search-sync";

describe("mergeServerFilters", () => {
  it("shows a company, seniority and title the API read from typed text", () => {
    const next = mergeServerFilters(EMPTY_FILTER_DRAFT, { seniority: "vp", companyName: "Slice", jobTitle: "VP Sales" });
    expect(next).toMatchObject({ seniority: "vp", companyName: "Slice", jobTitle: "VP Sales" });
  });

  it("adds a single industry to the industries list", () => {
    expect(mergeServerFilters(EMPTY_FILTER_DRAFT, { industry: "Fintech" })?.industries).toEqual(["Fintech"]);
    const already = { ...EMPTY_FILTER_DRAFT, industries: ["Fintech"] };
    expect(mergeServerFilters(already, { industry: "Fintech" })).toBeNull();
  });

  it("turns an employee range into the size buckets it overlaps", () => {
    expect(mergeServerFilters(EMPTY_FILTER_DRAFT, { minEmployees: 50, maxEmployees: 200 })?.companySizes).toEqual(["11-50", "51-200"]);
    expect(mergeServerFilters(EMPTY_FILTER_DRAFT, { minEmployees: 1000 })?.companySizes).toEqual(["501-1000", "1000+"]);
  });

  it("does not override size buckets the user already picked", () => {
    const draft = { ...EMPTY_FILTER_DRAFT, companySizes: ["1-10"] };
    expect(mergeServerFilters(draft, { minEmployees: 50, maxEmployees: 200 })).toBeNull();
  });

  it("maps employeeBuckets and stringifies numbers for text inputs", () => {
    const next = mergeServerFilters(EMPTY_FILTER_DRAFT, { employeeBuckets: ["51-200"], minYearsInRole: 2, currentlyHiring: true });
    expect(next).toMatchObject({ companySizes: ["51-200"], minYearsInRole: "2", currentlyHiring: true });
  });

  it("returns null when nothing changes and ignores unknown keys", () => {
    expect(mergeServerFilters({ ...EMPTY_FILTER_DRAFT, companyName: "Slice" }, { companyName: "Slice", somethingElse: 1 })).toBeNull();
  });
});
