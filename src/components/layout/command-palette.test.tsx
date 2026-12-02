import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./command-palette";
import { openCommandPalette } from "@/lib/command-palette-events";
import { act } from "react";

// jsdom doesn't implement scrollIntoView; cmdk calls it internally when its selected item changes.
Element.prototype.scrollIntoView = vi.fn();

const mockPush = vi.fn();
let mockPathname = "/dashboard";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
}));

const mockListActivations = vi.fn();
vi.mock("@/lib/enrichment", () => ({
  useEnrichmentApi: () => ({ listActivations: mockListActivations }),
}));

const mockListCompanies = vi.fn();
vi.mock("@/lib/crm/companies", () => ({
  useCompaniesApi: () => ({ list: mockListCompanies }),
}));

const mockListContacts = vi.fn();
vi.mock("@/lib/crm/contacts", () => ({
  useContactsApi: () => ({ list: mockListContacts }),
}));

const mockListDeals = vi.fn();
vi.mock("@/lib/crm/deals", () => ({
  useDealsApi: () => ({ list: mockListDeals }),
}));

vi.mock("@/components/prospects/prospect-detail-sheet", () => ({
  ProspectDetailSheet: ({ prospect }: { prospect: { prospectId: string } }) => <div data-testid="prospect-sheet">{prospect.prospectId}</div>,
}));

function renderPalette(opts: { permissions?: string[]; features?: Record<string, boolean> } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["me"], { role: "member", permissions: opts.permissions ?? [] });
  if (opts.features) queryClient.setQueryData(["access"], { status: "active", features: opts.features, request: null });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <CommandPalette />
    </QueryClientProvider>
  );
  return { ...view, queryClient };
}

function openPalette() {
  fireEvent.keyDown(document, { key: "k", metaKey: true });
}

describe("CommandPalette — real CRM search", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListCompanies.mockResolvedValue({ data: [], total: 0 });
    mockListContacts.mockResolvedValue({ data: [], total: 0 });
    mockListDeals.mockResolvedValue({ data: [], total: 0 });
  });

  afterEach(() => cleanup());

  it("does not search until at least 2 characters are typed", async () => {
    renderPalette();
    openPalette();

    const input = screen.getByPlaceholderText(/search companies, contacts, deals/i);
    fireEvent.change(input, { target: { value: "a" } });

    await new Promise((r) => setTimeout(r, 350));
    expect(mockListCompanies).not.toHaveBeenCalled();
  });

  it("searches companies/contacts/deals in parallel and shows real results", async () => {
    mockListCompanies.mockResolvedValue({
      data: [{ id: "c-1", name: "Quicksilver Robotics", domain: "quicksilver.com" }],
      total: 1,
    });
    renderPalette();
    openPalette();

    const input = screen.getByPlaceholderText(/search companies, contacts, deals/i);
    fireEvent.change(input, { target: { value: "quick" } });

    await screen.findByText("Quicksilver Robotics", {}, { timeout: 2000 });
    expect(mockListCompanies).toHaveBeenCalledWith(expect.objectContaining({ search: "quick" }));
    expect(mockListContacts).toHaveBeenCalledWith(expect.objectContaining({ search: "quick" }));
    expect(mockListDeals).toHaveBeenCalledWith(expect.objectContaining({ search: "quick" }));
  });

  it("navigates to the company's detail page when selected", async () => {
    mockListCompanies.mockResolvedValue({
      data: [{ id: "c-1", name: "Quicksilver Robotics", domain: "quicksilver.com" }],
      total: 1,
    });
    renderPalette();
    openPalette();

    const input = screen.getByPlaceholderText(/search companies, contacts, deals/i);
    fireEvent.change(input, { target: { value: "quick" } });

    const item = await screen.findByText("Quicksilver Robotics", {}, { timeout: 2000 });
    fireEvent.click(item);

    expect(mockPush).toHaveBeenCalledWith("/crm/companies/c-1");
  });
});

describe("CommandPalette — opening and closing", () => {
  afterEach(() => cleanup());

  it("opens from the top bar search button and closes on Escape with the search cleared", () => {
    renderPalette();
    expect(screen.queryByPlaceholderText(/search companies, contacts, deals/i)).toBeNull();

    act(() => openCommandPalette());
    const input = screen.getByPlaceholderText(/search companies, contacts, deals/i);
    fireEvent.change(input, { target: { value: "north" } });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByPlaceholderText(/search companies, contacts, deals/i)).toBeNull();

    act(() => openCommandPalette());
    expect((screen.getByPlaceholderText(/search companies, contacts, deals/i) as HTMLInputElement).value).toBe("");
  });
});

describe("CommandPalette — pages, saved prospects and recents", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockPathname = "/dashboard";
    mockListCompanies.mockResolvedValue({ data: [], total: 0 });
    mockListContacts.mockResolvedValue({ data: [], total: 0 });
    mockListDeals.mockResolvedValue({ data: [], total: 0 });
    mockListActivations.mockResolvedValue({
      data: [
        { prospectId: "p-1", snapshot: { fullName: "Priya Shah", title: "VP Sales", companyName: "Northwind Analytics" } },
        { prospectId: "p-2", snapshot: { fullName: "Marcus Bennett", title: "CFO", companyName: "Bluepeak" } },
      ],
      total: 2,
    });
  });
  afterEach(() => cleanup());

  it("only offers pages the sidebar would show for this user's permissions and plan", () => {
    renderPalette({ permissions: [], features: { sequences: false } });
    openPalette();
    expect(screen.queryByText("Sequences")).toBeNull();
    expect(screen.queryByText("Enrichment · Waterfall")).toBeNull(); // needs enrichment:read
    expect(screen.getAllByText("Command Center").length).toBeGreaterThan(0);
  });

  it("skips CRM record search when CRM is not on the plan", async () => {
    renderPalette({ features: { crm: false } });
    openPalette();
    fireEvent.change(screen.getByPlaceholderText(/search companies/i), { target: { value: "north" } });
    await new Promise((r) => setTimeout(r, 350));
    expect(mockListCompanies).not.toHaveBeenCalled();
  });

  it("finds saved prospects in the browser and opens their sheet without visiting the paid search page", async () => {
    renderPalette({ permissions: ["enrichment:read"] });
    openPalette();
    fireEvent.change(screen.getByPlaceholderText(/saved prospects/i), { target: { value: "priya" } });
    const item = await screen.findByText("Priya Shah");
    expect(screen.queryByText("Marcus Bennett")).toBeNull();
    fireEvent.click(item);
    expect((await screen.findByTestId("prospect-sheet")).textContent).toBe("p-1");
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockListActivations).toHaveBeenCalledTimes(1);
  });

  it("does not load saved prospects without permission to read them", async () => {
    renderPalette({ permissions: [] });
    openPalette();
    fireEvent.change(screen.getByPlaceholderText(/search companies/i), { target: { value: "priya" } });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockListActivations).not.toHaveBeenCalled();
  });

  it("names submenu pages with their parent so Overview pages stay distinguishable", () => {
    renderPalette({ permissions: ["enrichment:read"] });
    openPalette();
    expect(screen.getByText("Enrichment · Overview")).toBeTruthy();
    // LinkedIn Enrichment and CRM each have an Overview, listed under their own section.
    expect(screen.getByText("LinkedIn Enrichment")).toBeTruthy();
    expect(screen.getAllByText("Overview").length).toBeGreaterThanOrEqual(2);
  });

  it("lists recently opened pages and picked records first when the search box is empty", async () => {
    mockListCompanies.mockResolvedValue({ data: [{ id: "c-1", name: "Quicksilver Robotics", domain: "quicksilver.com" }], total: 1 });
    renderPalette();
    openPalette();
    fireEvent.change(screen.getByPlaceholderText(/search companies/i), { target: { value: "quick" } });
    fireEvent.click(await screen.findByText("Quicksilver Robotics", {}, { timeout: 2000 }));

    openPalette();
    const recent = screen.getByText("Recent").closest("[cmdk-group]") as HTMLElement;
    expect(recent.textContent).toContain("Quicksilver Robotics");
    expect(recent.textContent).not.toContain("Command Center"); // the page already on screen
  });
});

describe("CommandPalette — people not saved in the workspace", () => {
  const jana = { prospectId: "p-9", fullName: "Jana Harper", title: "Chief Financial Officer", companyName: "Finster AI" };
  const settle = () => screen.findByText(/Search all prospects for/, {}, { timeout: 3000 });
  const type = (value: string) => fireEvent.change(screen.getByPlaceholderText(/search companies/i), { target: { value } });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockListCompanies.mockResolvedValue({ data: [], total: 0 });
    mockListContacts.mockResolvedValue({ data: [], total: 0 });
    mockListDeals.mockResolvedValue({ data: [], total: 0 });
    mockListActivations.mockResolvedValue({ data: [], total: 0 });
  });
  afterEach(() => cleanup());

  it("finds people from search results seen this visit, even after that search leaves the cache", async () => {
    const { queryClient } = renderPalette();
    const key = ["prospects", "search", { query: "" }, 1, 25];
    act(() => {
      queryClient.setQueryData(key, { results: [jana], total: 1 });
      queryClient.removeQueries({ queryKey: key });
    });
    openPalette();
    type("jana harper");
    fireEvent.click(await screen.findByText("Jana Harper"));
    expect((await screen.findByTestId("prospect-sheet")).textContent).toBe("p-9");
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("offers a paid search instead of a dead end, and only runs it when chosen", async () => {
    renderPalette();
    openPalette();
    type("jana harper");
    expect(screen.queryByText(/Search all prospects/)).toBeNull(); // not before free lookups settle
    await settle();
    expect(screen.queryByText("No results found.")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(/Search all prospects for/));
    expect(mockPush).toHaveBeenCalledWith("/prospects/search?q=jana%20harper");
  });

  it("never selects the paid search while a free result matches", async () => {
    renderPalette();
    openPalette();
    type("sequences");
    await settle();
    expect(screen.getByText(/Search all prospects for/)).toBeTruthy();
    const items = Array.from(document.querySelectorAll("[cmdk-item]"));
    expect(items[items.length - 1].textContent).toContain("Search all prospects");
    expect(document.querySelector('[cmdk-item][aria-selected="true"]')?.textContent).not.toContain("Search all prospects");
  });
});
