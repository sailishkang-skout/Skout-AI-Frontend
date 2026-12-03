import { cleanup, fireEvent, render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarPanel } from "./sidebar";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

function renderSidebar(permissions: string[], features?: Record<string, boolean>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["me"], { role: "member", permissions });
  if (features) queryClient.setQueryData(["access"], { status: "active", features, request: null });
  return render(
    <QueryClientProvider client={queryClient}>
      <SidebarPanel />
    </QueryClientProvider>
  );
}

function groupLabels(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("nav > div > button")).map((el) => el.textContent ?? "");
}

describe("SidebarPanel — section grouping", () => {
  beforeEach(() => {
    window.history.pushState({}, "", "/");
  });

  afterEach(() => cleanup());

  it("renders the Command Center's own grouping, with every route folded in exactly once", async () => {
    const { container, findByText } = renderSidebar([]);
    await findByText("Skout AI");

    // LinkedIn Enrichment needs the enrichment permission, so it is left out here.
    expect(groupLabels(container)).toEqual(["Home", "Prospects", "Engage", "CRM", "Dexter AI", "Insights"]);
    cleanup();
    const reader = renderSidebar(["enrichment:read"]);
    await reader.findByText("Skout AI");
    expect(groupLabels(reader.container)).toEqual(["Home", "Prospects", "Engage", "LinkedIn Enrichment", "CRM", "Dexter AI", "Insights"]);
  });

  it("has one link per section, with Settings and Help pinned below", async () => {
    const { container, findByText } = renderSidebar(["enrichment:read"]);
    await findByText("Skout AI");
    const links = Array.from(container.querySelectorAll("a")).map((a) => a.textContent);
    expect(links).toHaveLength(31); // + Approvals (Phase C), Today (Phase D)
    expect(links).not.toContain("Waterfall"); // a tab, not a sidebar entry
    expect(links.slice(-2)).toEqual(["Help & guides", "Settings"]);
  });

  it("opens a section at the first tab the user may see, and drops sections with none", async () => {
    const none = renderSidebar([]);
    await none.findByText("Skout AI");
    expect(none.queryByRole("button", { name: "LinkedIn Enrichment" })).toBeNull();
    // Email tools need no enrichment permission, so Enrichment opens there.
    expect(none.getByText("Enrichment").closest("a")?.getAttribute("href")).toBe("/intelligence/email");
    expect(none.getByText("Revenue").closest("a")?.getAttribute("href")).toBe("/crm/intelligence");
    none.unmount();
    const reader = renderSidebar(["enrichment:read"]);
    await reader.findByText("Skout AI");
    expect(reader.getByText("Enrichment").closest("a")?.getAttribute("href")).toBe("/enrichment");
    expect(reader.getByRole("button", { name: "LinkedIn Enrichment" })).toBeTruthy();
    expect(reader.getByText("Job changes").closest("a")?.getAttribute("href")).toBe("/enrichment/job-changes");
  });
});

describe("SidebarPanel — early access feature switches", () => {
  afterEach(() => cleanup());

  it("hides a switched-off area and keeps the rest", async () => {
    const { findByText, queryByText, getByText } = renderSidebar([], { sequences: false });
    await findByText("Skout AI");
    expect(queryByText("Sequences")).toBeNull();
    expect(getByText("Lists & Smart Lists")).toBeTruthy();
  });

  it("shows everything when no switches are loaded", async () => {
    const { findByText, getAllByText } = renderSidebar([]);
    await findByText("Skout AI");
    expect(getAllByText("Sequences").length).toBeGreaterThan(0);
  });
});

describe("SidebarPanel — collapsing", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("folds a nav group away when its heading is clicked, and opens it again", async () => {
    const { findByText, getByRole, queryByText } = renderSidebar([]);
    await findByText("Skout AI");
    const heading = getByRole("button", { name: "CRM" });
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(heading);
    expect(heading.getAttribute("aria-expanded")).toBe("false");
    expect(queryByText("Deals")).toBeNull();
    fireEvent.click(heading);
    expect(queryByText("Deals")).not.toBeNull();
  });

  it("shows only icons, labelled for screen readers, when the sidebar is collapsed", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(["me"], { role: "member", permissions: [] });
    const { getByRole, getByLabelText, queryByText } = render(
      <QueryClientProvider client={queryClient}>
        <SidebarPanel collapsed onToggleCollapsed={() => {}} />
      </QueryClientProvider>
    );
    expect(getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
    expect(getByLabelText("Deals").getAttribute("href")).toBe("/crm/deals");
    expect(queryByText("Deals")).toBeNull();
  });
});
