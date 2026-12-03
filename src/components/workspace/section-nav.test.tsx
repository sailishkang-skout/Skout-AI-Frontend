import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { activeEntry, allNavGroups, sidebarGroups } from "./nav-config";
import { SectionNav } from "./section-nav";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn() }) }));

function renderAt(pathname: string, me: { role: string; permissions: string[] }, features?: Record<string, boolean>) {
  nav.pathname = pathname;
  const client = new QueryClient();
  client.setQueryData(["me"], me);
  if (features) client.setQueryData(["access"], { status: "active", features, request: null });
  render(
    <QueryClientProvider client={client}>
      <SectionNav>
        <p>page</p>
      </SectionNav>
    </QueryClientProvider>
  );
}
const tabs = (name: string) => within(screen.getByRole("navigation", { name })).getAllByRole("link").map((a) => a.textContent);

afterEach(() => cleanup());

describe("SectionNav", () => {
  it("shows a section's pages as tabs, limited to the user's permissions", () => {
    renderAt("/enrichment/capture-queue", { role: "member", permissions: ["enrichment:read", "enrichment:capture", "enrichment:enrich"] });
    expect(tabs("Capture pages")).toEqual(["Capture", "Capture queue", "Add LinkedIn link"]);
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Capture queue");
    cleanup();
    // A reader sees only the queue, and one tab is no tabs.
    renderAt("/enrichment/capture-queue", { role: "member", permissions: ["enrichment:read"] });
    expect(screen.queryByRole("navigation", { name: "Capture pages" })).toBeNull();
  });

  it("shows Workbooks V2 only when the workspace explicitly has it on, and only to enrichment readers", () => {
    const reader = { role: "member", permissions: ["enrichment:read"] };
    const has = () => screen.queryByRole("link", { name: "Workbooks" }) !== null;
    for (const features of [undefined, {}, { enrichment: true }, { workbooks_v2: false }] as Array<Record<string, boolean> | undefined>) {
      renderAt("/enrichment", reader, features);
      expect(has()).toBe(false);
      expect(screen.getByRole("link", { name: "Waterfall" }).getAttribute("href")).toBe("/enrichment/workbooks");
      cleanup();
    }
    renderAt("/enrichment", reader, { workbooks_v2: true });
    expect(screen.getByRole("link", { name: "Workbooks" }).getAttribute("href")).toBe("/enrichment/workbooks-v2");
    cleanup();
    renderAt("/intelligence/email", { role: "member", permissions: [] }, { workbooks_v2: true });
    expect(has()).toBe(false);
  });

  it("keeps admin-only pages from members", () => {
    renderAt("/crm/intelligence", { role: "member", permissions: [] });
    expect(tabs("Revenue pages")).toEqual(["Deal health", "Forecast"]);
    cleanup();
    renderAt("/crm/intelligence", { role: "owner", permissions: [] });
    expect(tabs("Revenue pages")).toEqual(["Overview", "Deal health", "Forecast", "CRO Copilot", "GTM learning"]);
  });

  it("groups settings pages into tabs, with the open group's pages under them", () => {
    renderAt("/settings/team", { role: "member", permissions: [] });
    expect(tabs("Settings sections")).toEqual(["Workspace", "Connections", "Data & alerts", "Security & admin"]);
    expect(tabs("Settings pages")).toEqual(["General & billing", "Team", "Ideal customer profile", "Setup wizard"]);
    expect(screen.getByRole("link", { name: "Connections" }).getAttribute("href")).toBe("/settings/integrations");
    expect(screen.getByRole("link", { current: "page" }).textContent).toBe("Team");
    cleanup();
    renderAt("/settings/sso", { role: "member", permissions: [] });
    expect(tabs("Settings pages")).not.toContain("Control plane");
    cleanup();
    renderAt("/profile", { role: "member", permissions: [] });
    expect(tabs("Your account pages")).toEqual(["Profile", "Password & sessions", "Notifications"]);
  });

  it("keeps phone numbers with calling", () => {
    renderAt("/settings/numbers", { role: "member", permissions: [] });
    expect(tabs("Calling & voice pages")).toEqual(["Calling", "Phone numbers", "LinkedIn voice"]);
  });

  it("adds nothing to record pages or single-page sections", () => {
    for (const path of ["/crm/companies/abc", "/dashboard"]) {
      renderAt(path, { role: "owner", permissions: [] });
      expect(screen.queryByRole("navigation")).toBeNull();
      expect(screen.getByText("page")).toBeTruthy();
      cleanup();
    }
  });
});

describe("SectionNav and the keyboard (WB2-115)", () => {
  it("brings the open tab into view by scrolling only its row, never with scrollIntoView", () => {
    // scrollIntoView moves where the keyboard starts from, so the first Tab would jump past "Skip to content".
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const scrolled: number[] = [];
    Object.defineProperty(HTMLUListElement.prototype, "scrollLeft", { configurable: true, get: () => 0, set: (value: number) => void scrolled.push(value) });
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { left: this.tagName === "LI" ? 500 : 0 } as DOMRect;
    });
    try {
      renderAt("/enrichment", { role: "member", permissions: ["enrichment:read"] });
      expect(scrolled).toEqual([500]);
      expect(scrollIntoView).not.toHaveBeenCalled();
    } finally {
      rect.mockRestore();
      delete (HTMLUListElement.prototype as { scrollLeft?: number }).scrollLeft;
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});

describe("nav config", () => {
  it("lists every page once", () => {
    const hrefs = allNavGroups.flatMap((g) => g.items).flatMap((i) => (i.children ?? [i]).map((c) => c.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("highlights the closest section", () => {
    const items = sidebarGroups.flatMap((g) => g.items);
    expect(activeEntry(items, "/enrichment/people/1")?.label).toBe("People");
    expect(activeEntry(items, "/enrichment/workbooks")?.label).toBe("Enrichment");
    expect(activeEntry(items, "/crm/deals/1")?.label).toBe("Deals");
    expect(activeEntry(items, "/crm")?.label).toBe("Overview");
  });
});
