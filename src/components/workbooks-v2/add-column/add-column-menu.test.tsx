import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { AddColumnMenu } from "./add-column-menu";

let permissions = ["enrichment:read", "enrichment:capture", "enrichment.run"];
vi.mock("@/lib/workspace-role", () => ({ useWorkspaceRole: () => ({ permissions: new Set(permissions), hasPermission: (k: string) => permissions.includes(k), isLoading: false }) }));
const api = vi.fn();
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => api, useAuthReady: () => true }));

const NAME = "aaaaaaaa-0000-0000-0000-000000000001";
const DOMAIN = "aaaaaaaa-0000-0000-0000-000000000002";
const LINKEDIN = "aaaaaaaa-0000-0000-0000-000000000003";
const COMPANY = "aaaaaaaa-0000-0000-0000-000000000004";
const SENT = "aaaaaaaa-0000-0000-0000-000000000005";
const columns: WorkbookColumn[] = [
  { id: NAME, name: "Full name", type: "input", config: {} },
  { id: DOMAIN, name: "Website", type: "input", config: { dataType: "domain" } },
  { id: LINKEDIN, name: "LinkedIn", type: "input", config: { dataType: "linkedin_url" } },
  { id: COMPANY, name: "Company", type: "enrichment", operation: "company_data", config: { fields: ["industry", "headcount"] } },
  { id: SENT, name: "Sent", type: "action", operation: "add_to_list", config: {} },
];
const W = "/api/v1/workbooks-v2/w1";
let routes: Record<string, (body: unknown) => unknown>;
const added = () => api.mock.calls.filter(([p, init]) => p === `${W}/columns` && init?.method === "POST").map(([, init]) => JSON.parse(init.body));
const onAdded = vi.fn();

function show(shown: WorkbookColumn[] = columns) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AddColumnMenu workbookId="w1" columns={shown} onAdded={onAdded} />
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: "Add column" }));
}
const dialog = () => within(screen.getByRole("dialog"));
const pick = (kind: string) => fireEvent.click(dialog().getByRole("button", { name: kind }));
const choose = (label: string | RegExp, value: string) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });
const submit = () => act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Add column" })));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const problem = () => dialog().getAllByRole("alert").map((a) => a.textContent).join(" ");

describe("Add column", () => {
  beforeEach(() => {
    permissions = ["enrichment:read", "enrichment:capture", "enrichment.run"];
    vi.clearAllMocks();
    routes = {
      [`POST ${W}/columns`]: () => ({ data: {}, columns: [] }),
      [`GET ${W}/columns/input-suggestions?operation=find_email`]: () => ({ data: { inputs: { linkedinUrl: { columnId: LINKEDIN } }, ambiguous: [] } }),
      [`GET ${W}/columns/input-suggestions?operation=company_data`]: () => ({ data: { inputs: {}, ambiguous: [] } }),
      [`GET ${W}/ai-templates`]: () => ({ data: [{ key: "summarise_company", name: "Summarise company", description: "Two sentences.", config: { prompt: `Describe {{${DOMAIN}}} for [Company]`, output: { type: "text" }, webResearch: true, template: "summarise_company" }, slots: [{ key: "company", label: "Company", columnId: null }], ready: false }] }),
    };
    api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
      const answer = routes[`${init?.method ?? "GET"} ${path}`];
      if (!answer) throw new Error(`Unexpected ${init?.method ?? "GET"} ${path}`);
      return answer(init?.body ? JSON.parse(init.body) : undefined);
    });
  });
  afterEach(() => cleanup());

  it("groups the kinds of column", () => {
    show();
    const group = (name: string) => within(screen.getByRole("region", { name })).getAllByRole("button").map((b) => b.textContent);
    expect(group("Input")).toEqual(["Text", "Number", "Email", "Web address", "LinkedIn URL", "Domain", "Phone", "Date", "Checkbox"]);
    // LinkedIn profile and Company domain from name are not offered: no data source can fill them yet.
    expect(group("Enrichment")).toEqual(["Find work email", "Verify email", "Find mobile or direct phone", "Company data"]);
    expect(group("AI")).toEqual(["AI column"]);
    expect(group("Formula")).toHaveLength(11);
    expect(group("Actions")).toEqual(["Add to sequence", "Add to list", "Push to CRM", "Send to webhook"]);
    expect(api).not.toHaveBeenCalled();
  });

  it("refuses a name already used, whatever its case", async () => {
    show();
    pick("Text");
    choose("Column name", " website ");
    expect(problem()).toContain("Another column already has this name.");
    await submit();
    expect(added()).toEqual([]);
  });

  it("starts an enrichment from the suggested columns and saves ids, not names", async () => {
    show();
    pick("Find work email");
    await waitFor(() => expect((dialog().getByLabelText("LinkedIn URL") as HTMLSelectElement).value).toBe(LINKEDIN));
    // Nobody is shown an id; action results can't be chosen.
    expect(screen.getByRole("dialog").textContent).not.toContain("aaaaaaaa");
    expect(screen.getByRole("dialog").textContent).not.toContain("Sent");
    await submit();
    expect(added()).toEqual([{ name: "Find work email", type: "enrichment", operation: "find_email", config: { inputs: { linkedinUrl: { columnId: LINKEDIN } }, quality: { mustBeValid: true, acceptCatchAll: false } } }]);
    expect(onAdded).toHaveBeenCalled();
    await closed();
  });

  it("says what is missing before sending, and takes a field of another column", async () => {
    show();
    pick("Company data");
    await submit();
    expect(problem()).toContain("Needs a company domain or a company name — add the missing column or map an existing one in column settings.");
    expect(added()).toEqual([]);
    choose("Company domain", DOMAIN);
    fireEvent.click(dialog().getByRole("checkbox", { name: "Description" }));
    await submit();
    expect(added()[0].config).toEqual({ inputs: { companyDomain: { columnId: DOMAIN } }, fields: ["industry", "headcount", "location", "revenueBand", "linkedinUrl"] });
  });

  it("shows every reason the API refuses, creates nothing, and keeps what was chosen", async () => {
    routes[`POST ${W}/columns`] = () => {
      throw new ApiError("Refused", 422, { details: { errors: [{ message: "This would make the columns depend on each other." }] } });
    };
    show();
    pick("Text");
    await submit();
    expect(problem()).toContain("depend on each other");
    expect(onAdded).not.toHaveBeenCalled();
    expect((dialog().getByLabelText("Column name") as HTMLInputElement).value).toBe("Text");
  });

  it("puts columns into a prompt with “/” or Insert column, and saves their references", async () => {
    show();
    pick("AI column");
    const prompt = dialog().getByLabelText("Prompt") as HTMLTextAreaElement;
    fireEvent.change(prompt, { target: { value: "Greet " } });
    prompt.setSelectionRange(6, 6);
    fireEvent.keyDown(prompt, { key: "/" });
    fireEvent.change(dialog().getByLabelText("Find a column"), { target: { value: "full" } });
    fireEvent.keyDown(dialog().getByLabelText("Find a column"), { key: "Enter" });
    expect(prompt.value).toBe("Greet «Full name»");
    fireEvent.change(prompt, { target: { value: "Greet «Full name» in " } });
    prompt.setSelectionRange(21, 21);
    fireEvent.click(dialog().getByRole("button", { name: "Insert column" }));
    fireEvent.click(dialog().getByRole("option", { name: "Company → Industry" }));
    expect(prompt.value).toBe("Greet «Full name» in «Company.industry»");
    await submit();
    expect(added()[0]).toEqual({ name: "AI column", type: "ai", config: { prompt: `Greet {{${NAME}}} in {{${COMPANY}.industry}}`, output: { type: "text" }, webResearch: false } });
  });

  it("leaves a typed “/” alone inside an address, and when the list is closed", () => {
    show();
    pick("AI column");
    const prompt = dialog().getByLabelText("Prompt") as HTMLTextAreaElement;
    fireEvent.change(prompt, { target: { value: "https:" } });
    prompt.setSelectionRange(6, 6);
    fireEvent.keyDown(prompt, { key: "/" });
    expect(dialog().queryByLabelText("Find a column")).toBeNull();
    fireEvent.change(prompt, { target: { value: "a " } });
    prompt.setSelectionRange(2, 2);
    fireEvent.keyDown(prompt, { key: "/" });
    fireEvent.keyDown(dialog().getByLabelText("Find a column"), { key: "Escape" });
    expect(prompt.value).toBe("a /");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("starts from a template, asks for its missing column, and tests on 3 rows without adding anything", async () => {
    routes[`POST ${W}/ai-test`] = () => ({ data: { rows: [{ rowId: 9, status: "ok", output: "Makes pumps.", researched: true, sources: ["https://acme.com/about", "javascript:alert(1)"] }], passedOver: {}, used: {}, remaining: {} } });
    show();
    pick("AI column");
    await waitFor(() => expect(dialog().getByRole("option", { name: "Summarise company" })).toBeTruthy());
    choose("Start from", "summarise_company");
    const prompt = dialog().getByLabelText("Prompt") as HTMLTextAreaElement;
    expect(prompt.value).toBe("Describe «Website» for [Company]");
    await submit();
    expect(problem()).toContain("Replace “[Company]”");
    fireEvent.change(prompt, { target: { value: "Describe «Website»" } });
    await act(async () => void fireEvent.click(dialog().getByRole("button", { name: "Test on 3 rows" })));
    expect((await dialog().findByRole("list", { name: "Test answers" })).textContent).toContain("Makes pumps.");
    expect(dialog().getByRole("link").getAttribute("href")).toBe("https://acme.com/about");
    expect(dialog().getAllByRole("link")).toHaveLength(1);
    expect(added()).toEqual([]);
  });

  it("offers testing only to those who may run", () => {
    permissions = ["enrichment:read", "enrichment:capture"];
    show();
    pick("AI column");
    expect(dialog().queryByRole("button", { name: "Test on 3 rows" })).toBeNull();
  });

  it("refuses a reference to a column that isn't there", async () => {
    show();
    pick("AI column");
    fireEvent.change(dialog().getByLabelText("Prompt"), { target: { value: "Hello «Nobody»" } });
    await submit();
    expect(problem()).toContain("no column called “Nobody”");
    expect(added()).toEqual([]);
  });

  it("builds formulas in the shape the formula engine reads", async () => {
    show();
    pick("Join columns");
    choose("Part 1", NAME);
    choose("Part 2", `${COMPANY}.industry`);
    choose("Between parts", " - ");
    await submit();
    await closed();
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    pick("If, then, else");
    choose("If column", `${COMPANY}.headcount`);
    choose("Condition", "gt");
    choose("Compared with", "50");
    choose("Then: value", "large");
    await submit();
    expect(added().map((c) => c.config)).toEqual([
      { fn: "join", parts: [{ columnId: NAME }, { columnId: COMPANY, field: "industry" }], separator: " - " },
      { fn: "if_then_else", condition: { match: "all", rules: [{ columnId: COMPANY, field: "headcount", op: "gt", value: 50 }] }, then: { value: "large" }, else: { value: null } },
    ]);
  });

  it("refuses a pattern the formula engine can't run", async () => {
    show();
    pick("Extract with a pattern");
    choose("Read from", NAME);
    choose("Pattern", "(?=x)");
    await submit();
    expect(problem()).toContain("don’t support this pattern");
    expect(added()).toEqual([]);
  });

  it("pushes to Pipedrive people with the fields Pipedrive asks for (WB2-064)", async () => {
    routes[`GET ${W}/crm-targets/hubspot/contact`] = () => ({ data: { requiredFields: [["email"]], fields: [{ name: "email", label: "Email address", type: "string" }] } });
    routes[`GET ${W}/crm-targets/pipedrive/contact`] = () => ({
      data: { provider: "pipedrive", object: "contact", requiredFields: [["email"], ["name"]], fields: [{ name: "email", label: "Email", type: "varchar" }, { name: "name", label: "Name", type: "varchar" }] },
    });
    show();
    pick("Push to CRM");
    choose("CRM", "pipedrive");
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toContain("Pipedrive needs: Email, Name."));
    expect(dialog().getByRole("option", { name: "People" })).toBeTruthy();
    expect(screen.getByRole("dialog").textContent).toContain("Salesforce isn’t available yet.");
    choose("CRM field 1", "email");
    choose("Filled from 1", NAME);
    await submit();
    await closed();
    expect(added().map((c) => c.config)).toEqual([{ provider: "pipedrive", object: "contact", mapping: [{ crmField: "email", columnId: NAME }] }]);
  });

  it("lets Add to list use the emails a Find work email column found (WB2-074)", async () => {
    const FOUND = "aaaaaaaa-0000-0000-0000-000000000009";
    routes["GET /api/v1/lists"] = () => ({ data: [{ id: "list-1", name: "Targets" }] });
    routes[`GET ${W}/columns/input-suggestions?operation=find_email`] = () => ({ data: { inputs: { fullName: { columnId: NAME }, companyDomain: { columnId: DOMAIN } }, ambiguous: [] } });
    show([...columns.filter((c) => c.id !== LINKEDIN), { id: FOUND, name: "Work email", type: "enrichment", operation: "find_email", config: {} }]);
    pick("Add to list");
    await waitFor(() => expect((dialog().getByLabelText("Email") as HTMLSelectElement).value).toBe(FOUND));
    choose("List", "list-1");
    // Without an email or a LinkedIn URL, nobody could be told apart.
    choose("Email", "");
    await submit();
    expect(problem()).toContain("Choose an email or a LinkedIn URL column");
    choose("Email", FOUND);
    await submit();
    await closed();
    expect(added().map((c) => c.config)).toEqual([{ listId: "list-1", inputs: { email: { columnId: FOUND }, fullName: { columnId: NAME }, companyDomain: { columnId: DOMAIN } } }]);
  });

  it("sets up actions without running them", async () => {
    routes["GET /api/v1/lists"] = () => ({ data: [{ id: "list-1", name: "Targets" }] });
    routes[`GET ${W}/crm-targets/hubspot/contact`] = () => ({ data: { requiredFields: [["email"]], fields: [{ name: "email", label: "Email address", type: "string" }] } });
    show();
    pick("Add to list");
    await waitFor(() => expect(dialog().getByRole("option", { name: "Targets" })).toBeTruthy());
    await waitFor(() => expect((dialog().getByLabelText("LinkedIn URL") as HTMLSelectElement).value).toBe(LINKEDIN));
    choose("List", "list-1");
    await submit();
    await closed();
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    pick("Push to CRM");
    await waitFor(() => expect(dialog().getByRole("option", { name: "Email address" })).toBeTruthy());
    expect(screen.getByRole("dialog").textContent).toContain("HubSpot needs: Email address.");
    choose("CRM field 1", "email");
    choose("Filled from 1", NAME);
    await submit();
    await closed();
    fireEvent.click(screen.getByRole("button", { name: "Add column" }));
    pick("Send to webhook");
    choose("Web address", "http://example.com");
    await submit();
    expect(problem()).toContain("https://");
    choose("Web address", "https://example.com/hook");
    fireEvent.click(dialog().getByRole("checkbox", { name: "Full name" }));
    await submit();
    expect(added().map((c) => [c.operation, c.config])).toEqual([
      ["add_to_list", { listId: "list-1", inputs: { linkedinUrl: { columnId: LINKEDIN } } }],
      ["push_to_crm", { provider: "hubspot", object: "contact", mapping: [{ crmField: "email", columnId: NAME }] }],
      ["send_to_webhook", { url: "https://example.com/hook", columns: [{ columnId: NAME }] }],
    ]);
    expect(api.mock.calls.some(([p]) => /\/runs|confirm/.test(String(p)))).toBe(false);
  });
});
