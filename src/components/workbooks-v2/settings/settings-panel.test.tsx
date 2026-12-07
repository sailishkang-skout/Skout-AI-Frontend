import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import type { WorkbookColumn } from "@/lib/workbooks-v2-import";
import { answerWith, fakeApi, newClient, sent, type Routes } from "../test-api";
import { ColumnSettingsPanel } from "./settings-panel";

vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useAuthReady: () => true }));

const [FIRST, LAST, DOMAIN, SCORE, COL] = ["f", "l", "d", "s", "e"].map((x) => `${x.repeat(8)}-0000-0000-0000-000000000000`) as [string, string, string, string, string];
const email = (config: Record<string, unknown> = {}): WorkbookColumn => ({ id: COL, name: "Work email", type: "enrichment", operation: "find_email", config });
const base: WorkbookColumn[] = [
  { id: FIRST, name: "First name", type: "input", config: {} },
  { id: LAST, name: "Last name", type: "input", config: {} },
  { id: DOMAIN, name: "Domain", type: "input", config: { dataType: "domain" } },
  { id: SCORE, name: "Score", type: "input", config: { dataType: "number" } },
];
const PATCH = `PATCH /api/v1/workbooks-v2/w1/columns/${COL}`;
let routes: Routes;
const onClose = vi.fn();

function show(config: Record<string, unknown> = {}, canEdit = true, column = email(config)) {
  render(
    <QueryClientProvider client={newClient()}>
      <ColumnSettingsPanel workbookId="w1" column={column} columns={[...base, column]} canEdit={canEdit} onClose={onClose} />
    </QueryClientProvider>
  );
  return screen.findByRole("group", { name: "Where to look, in order" });
}
const choose = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const saved = () => sent("PATCH", `/api/v1/workbooks-v2/w1/columns/${COL}`)[0]?.config;
const order = () => within(screen.getByRole("group", { name: "Where to look, in order" })).getAllByRole("listitem").map((li) => `${li.textContent!.replace(/your key.*/, "")}:${(within(li).getByRole("checkbox") as HTMLInputElement).checked}`);
const summary = () => screen.getByTestId("condition-summary").textContent;

describe("Column settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routes = {
      "GET /api/v1/workbooks-v2/data-sources": () => ({ data: { find_email: [{ provider: "hunter", name: "Hunter.io" }, { provider: "wiza", name: "Wiza" }] } }),
      "GET /api/v1/workbooks-v2/w1/columns/input-suggestions?operation=find_email": () => ({ data: { inputs: { firstName: { columnId: FIRST }, lastName: { columnId: LAST }, companyDomain: { columnId: DOMAIN } }, ambiguous: [] } }),
      [PATCH]: () => ({ data: {}, columns: [] }),
    };
    answerWith(routes);
  });
  afterEach(() => cleanup());

  it("keeps a column nothing can fill yet editable, and says no new ones can be added", async () => {
    const profile: WorkbookColumn = { id: COL, name: "Profile", type: "enrichment", operation: "linkedin_profile", config: { inputs: { fullName: { columnId: FIRST }, companyDomain: { columnId: DOMAIN } }, fields: ["title"] } };
    await show({}, true, profile);
    expect(document.body.textContent).toContain("No data source can fill this kind of column yet");
    await click("Save settings");
    expect(saved()).toMatchObject({ fields: ["title"], inputs: { fullName: { columnId: FIRST } } });
  });

  it("says what is missing, suggests mappings by name, keeps the person's own choices, and saves ids", async () => {
    await show();
    expect(screen.getAllByRole("alert")[0]!.textContent).toBe("Needs a LinkedIn URL, or a name and a company domain — add the missing column or map an existing one in column settings.");
    await click("Save settings");
    expect(saved()).toBeUndefined();
    choose("First name", LAST);
    await click("Suggest from column names");
    expect((screen.getByLabelText("First name") as HTMLSelectElement).value).toBe(LAST);
    expect((screen.getByLabelText("Company domain") as HTMLSelectElement).value).toBe(DOMAIN);
    choose("First name", FIRST);
    // A column is never offered itself.
    expect(within(screen.getByLabelText("First name")).queryByRole("option", { name: "Work email" })).toBeNull();
    expect(screen.getByRole("dialog").textContent).not.toContain("ffffffff");
    await click("Save settings");
    expect(saved()).toEqual({
      inputs: { firstName: { columnId: FIRST }, lastName: { columnId: LAST }, companyDomain: { columnId: DOMAIN } },
      waterfall: { steps: [{ source: "skout", enabled: true }] },
      quality: { mustBeValid: true, acceptCatchAll: false },
    });
    expect(onClose).toHaveBeenCalled();
  });

  const MAPPED = { inputs: { linkedinUrl: { columnId: FIRST } } };

  it("orders Skout data and own keys, turns each on or off, and saves that order", async () => {
    await show(MAPPED);
    expect(order()).toEqual(["Skout data:true", "Hunter.io:false", "Wiza:false"]);
    await click("Move Wiza earlier");
    await click("Move Wiza earlier");
    fireEvent.click(screen.getByRole("checkbox", { name: /Wiza/ }));
    await click("Save settings");
    expect(saved().waterfall.steps).toEqual([{ source: "own_key", provider: "wiza", enabled: true }, { source: "skout", enabled: true }]);
  });

  it("can use only own keys, but needs at least one source", async () => {
    await show(MAPPED);
    fireEvent.click(screen.getByRole("checkbox", { name: "Skout data" }));
    await click("Save settings");
    expect(screen.getByText("Turn on at least one source.")).toBeTruthy();
    expect(saved()).toBeUndefined();
    fireEvent.click(screen.getByRole("checkbox", { name: /Hunter/ }));
    await click("Save settings");
    expect(saved().waterfall.steps).toEqual([{ source: "skout", enabled: false }, { source: "own_key", provider: "hunter", enabled: true }]);
  });

  it("drags a source onto another", async () => {
    await show(MAPPED);
    const items = () => within(screen.getByRole("group", { name: "Where to look, in order" })).getAllByRole("listitem");
    fireEvent.dragStart(items()[1]!);
    fireEvent.drop(items()[0]!);
    expect(order()[0]).toBe("Hunter.io:false");
  });

  it("restores everything saved, including a source whose key is gone", async () => {
    routes["GET /api/v1/workbooks-v2/data-sources"] = () => ({ data: { find_email: [] } });
    await show({
      ...MAPPED,
      waterfall: { steps: [{ source: "own_key", provider: "hunter", enabled: true }, { source: "skout", enabled: false }] },
      quality: { mustBeValid: false, acceptCatchAll: false },
      maxCreditsPerRow: 4,
      condition: { match: "any", rules: [{ columnId: SCORE, op: "gt", value: 80 }, { match: "all", rules: [{ columnId: DOMAIN, op: "in", value: ["a.com", "b.com"] }] }] },
    });
    expect(order()).toEqual(["hunter:true", "Skout data:false"]);
    expect(document.body.textContent).toContain("not connected: skipped");
    expect((screen.getByLabelText(/Max credits per row/) as HTMLInputElement).value).toBe("4");
    expect((screen.getByRole("checkbox", { name: "The email must verify as valid" }) as HTMLInputElement).checked).toBe(false);
    expect(summary()).toBe("Run only if Score is more than 80 or (Domain is any of a.com, b.com).");
    await click("Save settings");
    expect(saved().condition.rules[0]).toEqual({ columnId: SCORE, op: "gt", value: 80 });
    expect(saved().maxCreditsPerRow).toBe(4);
  });

  it("builds a condition, with a group, and refuses an incomplete one", async () => {
    await show(MAPPED);
    expect(summary()).toBe("Every row runs.");
    await click("Add condition");
    expect(summary()).toBe("Choose a column for every condition.");
    choose("Condition 1 column", SCORE);
    choose("Condition 1 comparison", "gte");
    expect(summary()).toContain("Enter a value");
    choose("Condition 1 value", "lots");
    expect(summary()).toContain("number or a date");
    choose("Condition 1 value", "80");
    await click("Add group");
    choose("Condition 2.1 column", DOMAIN);
    choose("Condition 2.1 comparison", "is_empty");
    await click("Add to group 2");
    choose("Condition 2.2 column", FIRST);
    choose("Condition 2.2 comparison", "in");
    choose("Condition 2.2 value", "IN, US");
    expect(summary()).toBe("Run only if Score is at least 80 and (Domain is empty or First name is any of IN, US).");
    await click("Save settings");
    expect(saved().condition).toEqual({
      match: "all",
      rules: [
        { columnId: SCORE, op: "gte", value: 80 },
        { match: "any", rules: [{ columnId: DOMAIN, op: "is_empty" }, { columnId: FIRST, op: "in", value: ["IN", "US"] }] },
      ],
    });
  });

  it("asks for a seniority of at least a level, from a list, on a text column only (PRD D8)", async () => {
    await show(MAPPED);
    await click("Add condition");
    choose("Condition 1 column", SCORE);
    choose("Condition 1 comparison", "seniority_at_least");
    expect(summary()).toContain("isn’t a text column");
    choose("Condition 1 column", FIRST);
    expect(summary()).toBe("Choose a seniority for “First name”.");
    choose("Condition 1 value", "vp");
    expect(summary()).toBe("Run only if First name is a seniority of at least VP.");
    await click("Save settings");
    expect(saved().condition).toEqual({ match: "all", rules: [{ columnId: FIRST, op: "seniority_at_least", value: "vp" }] });
  });

  it("removes a condition and a maximum entirely", async () => {
    await show({ ...MAPPED, maxCreditsPerRow: 4, condition: { match: "all", rules: [{ columnId: SCORE, op: "has_value" }] } });
    await click("Remove condition 1");
    choose(/Max credits per row/, "");
    await click("Save settings");
    expect(saved()).not.toHaveProperty("condition");
    expect(saved()).not.toHaveProperty("maxCreditsPerRow");
  });

  it.each(["-1", "1.5", "1001", "many"])("refuses %s as the maximum credits", async (value) => {
    await show(MAPPED);
    choose(/Max credits per row/, value);
    await click("Save settings");
    expect(document.body.textContent).toContain("whole number from 0 to 1,000");
    expect(saved()).toBeUndefined();
  });

  it("shows the API's reasons and keeps the panel open when it refuses", async () => {
    routes[PATCH] = () => {
      throw new ApiError("no", 422, { details: { errors: [{ message: "This would make the columns depend on each other." }] } });
    };
    await show(MAPPED);
    await click("Save settings");
    expect(document.body.textContent).toContain("depend on each other");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("offers only the quality rules the engine has", async () => {
    routes["GET /api/v1/workbooks-v2/data-sources"] = () => ({ data: {} });
    await show({ inputs: { companyDomain: { columnId: DOMAIN } }, fields: ["industry"] }, true, { id: COL, name: "Company", type: "enrichment", operation: "company_data", config: { inputs: { companyDomain: { columnId: DOMAIN } }, fields: ["industry"] } });
    expect(screen.getByText(/has no other quality rule/)).toBeTruthy();
    await click("Save settings");
    expect(saved()).toEqual({ inputs: { companyDomain: { columnId: DOMAIN } }, fields: ["industry"], waterfall: { steps: [{ source: "skout", enabled: true }] } });
  });

  it("lets a viewer look without changing", async () => {
    await show(MAPPED, false);
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
    expect((screen.getByLabelText("First name") as HTMLSelectElement).closest("fieldset[disabled]")).toBeTruthy();
  });
});

describe("\"Only run if\" on AI and action columns", () => {
  const OTHER = "a".repeat(8) + "-0000-0000-0000-000000000000";
  const ai: WorkbookColumn = { id: COL, name: "Opener", type: "ai", operation: null, config: { prompt: `Hi {{${FIRST}}}`, output: { type: "text" }, webResearch: false, template: "first_line" } };
  const action: WorkbookColumn = { id: COL, name: "Send", type: "action", operation: "send_to_webhook", config: { url: "https://hooks.example.com/in", columns: [{ columnId: FIRST }] } };
  const verdict: WorkbookColumn = { id: OTHER, name: "Verdict", type: "ai", operation: null, config: { output: { type: "fields", fields: [{ name: "score", type: "number" }] } } };

  beforeEach(() => {
    vi.clearAllMocks();
    routes = { [PATCH]: () => ({ data: {}, columns: [] }) };
    answerWith(routes);
  });
  afterEach(() => cleanup());

  const open = (column: WorkbookColumn, canEdit = true) =>
    render(
      <QueryClientProvider client={newClient()}>
        <ColumnSettingsPanel workbookId="w1" column={column} columns={[...base, verdict, column]} canEdit={canEdit} onClose={onClose} />
      </QueryClientProvider>
    );
  const addCondition = () => fireEvent.click(screen.getByRole("button", { name: "Add condition" }));

  it.each([
    ["an AI column", ai],
    ["an action column", action],
  ])("is saved on %s by column id, keeping every other setting", async (_name, column) => {
    open(column);
    expect(summary()).toBe("Every row runs.");
    addCondition();
    choose("Condition 1 column", SCORE);
    choose("Condition 1 comparison", "gt");
    choose("Condition 1 value", "80");
    expect(summary()).toBe("Run only if Score is more than 80.");
    await click("Save settings");
    expect(saved()).toEqual({ ...column.config, condition: { match: "all", rules: [{ columnId: SCORE, op: "gt", value: 80 }] } });
  });

  it("shows a saved condition again, under the column's new name after a rename", () => {
    const column = { ...ai, config: { ...ai.config, condition: { match: "all", rules: [{ columnId: SCORE, op: "gt", value: 80 }] } } };
    render(
      <QueryClientProvider client={newClient()}>
        <ColumnSettingsPanel workbookId="w1" column={column} columns={[...base.map((c) => (c.id === SCORE ? { ...c, name: "ICP score" } : c)), column]} canEdit onClose={onClose} />
      </QueryClientProvider>
    );
    expect(summary()).toBe("Run only if ICP score is more than 80.");
  });

  it("says what is wrong before saving: a missing column, or a value of the wrong kind", async () => {
    const column = { ...action, config: { ...action.config, condition: { match: "all", rules: [{ columnId: "9".repeat(8) + "-0000-0000-0000-000000000000", op: "has_value" }] } } };
    open(column);
    expect(summary()).toBe("Choose a column for every condition.");
    await click("Save settings");
    expect(saved()).toBeUndefined();
    cleanup();
    open({ ...ai, config: { ...ai.config, condition: { match: "all", rules: [{ columnId: SCORE, op: "equals", value: "high" }] } } });
    expect(summary()).toContain("Enter a number.");
  });

  it("removes the condition when it is taken away, and shows the API's refusal in words", async () => {
    routes[PATCH] = () => {
      throw new ApiError("bad", 422, { code: "INVALID_COLUMN_CONFIG", message: "bad", details: { errors: [{ path: "condition.rules.0", message: "\"Score\" holds number values" }] } });
    };
    open({ ...ai, config: { ...ai.config, condition: { match: "all", rules: [{ columnId: SCORE, op: "has_value" }] } } });
    fireEvent.click(screen.getByRole("button", { name: "Remove condition 1" }));
    await click("Save settings");
    expect(saved()).toEqual(ai.config);
    expect(document.body.textContent).toContain("holds number values");
  });

  it("lets someone without edit access read the condition and change nothing", () => {
    open({ ...ai, config: { ...ai.config, condition: { match: "all", rules: [{ columnId: SCORE, op: "has_value" }] } } }, false);
    expect(summary()).toBe("Run only if Score has a value.");
    expect(screen.queryByRole("button", { name: "Save settings" })).toBeNull();
  });
});

