// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { AuthShell } from "./auth-shell";

describe("AuthShell", () => {
  afterEach(cleanup);

  it("renders the Skout logo, the brand panel and the page content", () => {
    render(
      <AuthShell>
        <p>form goes here</p>
      </AuthShell>,
    );
    expect(screen.getByAltText("Skout")).toBeTruthy();
    expect(screen.getByText(/ready to talk/)).toBeTruthy();
    expect(screen.getByText("form goes here")).toBeTruthy();
  });
});
