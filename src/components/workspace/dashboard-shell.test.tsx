import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardShell } from "./dashboard-shell";

// The shell's own layout is what is tested; what it contains has its own tests.
const { through } = vi.hoisted(() => ({ through: ({ children }: { children: import("react").ReactNode }) => children }));
vi.mock("next/navigation", () => ({ usePathname: () => "/enrichment" }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined }) }));
vi.mock("sonner", () => ({ Toaster: () => null }));
vi.mock("@/components/workspace/sidebar", () => ({ SidebarPanel: () => <a href="/dashboard">Command Center</a>, TopBar: () => <button type="button">Search</button> }));
vi.mock("@/components/workspace/section-nav", () => ({ SectionNav: through }));
vi.mock("@/components/layout/icp-enforcement", () => ({ IcpEnforcement: through }));
vi.mock("@/components/onboarding/product-tour-provider", () => ({ ProductTourProvider: through, useProductTourOptional: () => null }));
vi.mock("@/components/layout/command-palette", () => ({ CommandPalette: () => null }));
vi.mock("@/components/access/access-gate", () => ({ AccessGate: through }));
vi.mock("@/lib/api-client", () => ({ authQueryOptions: {}, useAuthReady: () => true }));
vi.mock("@/lib/icp", () => ({ useIcpApi: () => ({ get: async () => null }) }));

afterEach(cleanup);

describe("DashboardShell (WB2-115 accessibility)", () => {
  it("offers a way past the sidebar and top bar as the first thing in the tab order", () => {
    const { container } = render(<DashboardShell><p>Page</p></DashboardShell>);
    const first = container.querySelector("a, button")!;
    expect(first).toBe(screen.getByRole("link", { name: "Skip to content" }));
    const main = screen.getByRole("main");
    expect(first.getAttribute("href")).toBe(`#${main.id}`);
    // Focusable by the link, without adding a tab stop of its own.
    expect(main.getAttribute("tabindex")).toBe("-1");
  });
});
