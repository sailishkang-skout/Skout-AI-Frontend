import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RUNS_UNAVAILABLE_NOTICE, RunsUnavailableNotice } from "./runs-unavailable-notice";

const shown = (access: Record<string, unknown> | null) => {
  const client = new QueryClient();
  if (access) client.setQueryData(["access"], { status: "active", features: { workbooks_v2: true }, request: null, ...access });
  render(
    <QueryClientProvider client={client}>
      <RunsUnavailableNotice />
    </QueryClientProvider>
  );
  return screen.queryByText(RUNS_UNAVAILABLE_NOTICE) !== null;
};

describe("RunsUnavailableNotice", () => {
  afterEach(cleanup);

  it("says so only where the API says runs can't start", () => {
    expect(shown({ workbookRunsAvailable: false })).toBe(true);
    cleanup();
    expect(shown({ workbookRunsAvailable: true })).toBe(false);
  });

  it("says nothing while that is unknown", () => {
    expect(shown({})).toBe(false);
    cleanup();
    expect(shown(null)).toBe(false);
  });
});
