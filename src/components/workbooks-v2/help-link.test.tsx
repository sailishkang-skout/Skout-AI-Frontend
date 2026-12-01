import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HelpLink } from "./help-link";

describe("Workbooks V2 help link", () => {
  it("is a link to the guide that opens in a new tab and says so to a screen reader", () => {
    render(<HelpLink />);
    const link = screen.getByRole("link", { name: /help/i });
    expect(link.getAttribute("href")).toBe("/guides/workbooks-v2");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.textContent).toContain("(opens in a new tab)");
  });
});
