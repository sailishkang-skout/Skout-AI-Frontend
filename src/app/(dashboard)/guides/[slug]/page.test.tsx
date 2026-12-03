import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GUIDE_CONTENT } from "@/lib/guide-content";
import GuidePage, { generateMetadata } from "./page";

const params = Promise.resolve({ slug: "workbooks-v2" });

afterEach(cleanup);

describe("guide page (WB2-115)", () => {
  it("has headings in order: the title, then one level-2 heading for each part", async () => {
    render(await GuidePage({ params }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workbooks V2 (beta)");
    const parts = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(parts).toEqual(["Watch the walkthrough", ...GUIDE_CONTENT["workbooks-v2"].sections.map((s) => s.title)]);
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
  });

  it("leaves room to scroll the last card clear of the floating assistant button", async () => {
    const { container } = render(await GuidePage({ params }));
    expect(container.querySelector(".pb-20")?.lastElementChild?.textContent).toContain("Your old workbooks");
  });

  it("names its browser tab after the guide", async () => {
    expect(await generateMetadata({ params })).toEqual({ title: "Workbooks V2 (beta) · Help · Skout AI" });
  });
});
