import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { answerWith, fakeApi, newClient, sent, type Routes } from "../test-api";
import { EmptyWorkbook } from "./empty-state";
import { TemplateDialog } from "./template-dialog";
import { TOUR_KEY, WorkbookTour } from "./tour";

vi.mock("@/lib/api-client", async (original) => ({ ...(await original<typeof import("@/lib/api-client")>()), useApiFetch: () => fakeApi, useAuthReady: () => true }));
const click = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

describe("an empty workbook", () => {
  afterEach(() => cleanup());
  it("offers three ways to start", async () => {
    const [onCsv, onList, onPaste] = [vi.fn(), vi.fn(), vi.fn()];
    render(<EmptyWorkbook onCsv={onCsv} onList={onList} onPaste={onPaste} />);
    await click("Upload CSV");
    await click("Add from a Skout list");
    await click("Paste rows");
    expect([onCsv, onList, onPaste].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
  });
});

describe("workbook templates", () => {
  let routes: Routes;
  let made: Array<{ name: string; type: string; operation?: string; config: any }>;
  const onCreated = vi.fn();
  const B = "/api/v1/workbooks-v2";
  beforeEach(() => {
    vi.clearAllMocks();
    made = [];
    routes = {
      [`POST ${B}`]: (body) => ({ data: { id: "new", name: body.name } }),
      [`POST ${B}/new/columns`]: (body) => {
        made.push(body);
        return { data: { id: `col-${made.length}` }, columns: [] };
      },
      [`GET ${B}/new/ai-templates`]: () => ({ data: [{ key: "first_line", config: { prompt: "Open to {{col-1}} at {{col-3}}, based on: [Company description]", output: { type: "text" }, webResearch: false, template: "first_line" } }] }),
      [`DELETE ${B}/new`]: () => ({ data: {} }),
    };
    answerWith(routes);
    render(
      <QueryClientProvider client={newClient()}>
        <TemplateDialog onCreated={onCreated} onClose={() => {}} />
      </QueryClientProvider>
    );
  });
  afterEach(() => cleanup());
  const create = async (name: string) => {
    fireEvent.click(screen.getByRole("radio", { name }));
    await click("Create workbook");
  };
  const shape = () => made.map((c) => [c.name, c.type, c.operation ?? c.config.dataType ?? ""]);

  it("makes the find-emails workbook: inputs, then a column reading them by id", async () => {
    await create("Find emails for a list of people");
    expect(sent("POST", B)).toEqual([{ name: "Find emails for a list of people" }]);
    expect(shape()).toEqual([["First name", "input", "text"], ["Last name", "input", "text"], ["Company domain", "input", "domain"], ["LinkedIn URL", "input", "linkedin_url"], ["Work email", "enrichment", "find_email"]]);
    expect(made[4]!.config.inputs).toEqual({ firstName: { columnId: "col-1" }, lastName: { columnId: "col-2" }, companyDomain: { columnId: "col-3" }, linkedinUrl: { columnId: "col-4" } });
    expect(onCreated).toHaveBeenCalledWith("new");
    expect(fakeApi.mock.calls.some(([p]) => /\/runs|\/rows|\/paste/.test(String(p)))).toBe(false);
  });

  it("makes the companies workbook", async () => {
    await create("Enrich a list of companies");
    expect(shape()).toEqual([["Company", "input", "text"], ["Company domain", "input", "domain"], ["Company data", "enrichment", "company_data"]]);
  });

  it("makes the outbound workbook, with the AI line reading the company description column", async () => {
    await create("Build a personalised outbound list");
    expect(shape().map((s) => s[1])).toEqual(["input", "input", "input", "input", "input", "enrichment", "enrichment", "ai"]);
    expect(made[7]!.config.prompt).toBe("Open to {{col-1}} at {{col-3}}, based on: {{col-7.description}}");
  });

  it("leaves nothing behind when a column is refused, and says why", async () => {
    routes[`POST ${B}/new/columns`] = () => {
      throw new ApiError("A workbook can have 200 columns.", 422, { message: "A workbook can have 200 columns." });
    };
    await create("Enrich a list of companies");
    expect(screen.getByRole("alert").textContent).toContain("A workbook can have 200 columns.");
    expect(screen.getByRole("alert").textContent).toContain("No workbook was left behind.");
    expect(sent("DELETE", `${B}/new`)).toHaveLength(1);
    expect(onCreated).not.toHaveBeenCalled();
  });
});

describe("the first-use guide", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => cleanup());
  const guide = () => screen.queryByRole("dialog", { name: "Workbook guide" });

  it("walks through add rows, add a column, run and export, then never returns", async () => {
    render(<WorkbookTour />);
    expect(guide()!.getAttribute("aria-modal")).toBe("false");
    const titles = [];
    for (let i = 0; i < 4; i++) {
      titles.push(guide()!.querySelector("p")!.textContent);
      await click(i === 3 ? "Done" : "Next");
    }
    expect(titles).toEqual(["1. Add rows", "2. Add a column", "3. Run", "4. Export"]);
    expect(window.localStorage.getItem(TOUR_KEY)).toBe("completed");
    cleanup();
    render(<WorkbookTour />);
    expect(guide()).toBeNull();
  });

  it.each(["Skip guide", "Escape"])("stays dismissed after %s", async (how) => {
    render(<WorkbookTour />);
    if (how === "Escape") fireEvent.keyDown(guide()!, { key: "Escape" });
    else await click(how);
    expect(guide()).toBeNull();
    cleanup();
    render(<WorkbookTour />);
    expect(guide()).toBeNull();
  });

  it("leaves the rest of the page usable", async () => {
    const used = vi.fn();
    render(
      <>
        <button type="button" data-tour="add-rows" onClick={used}>
          Add rows
        </button>
        <WorkbookTour />
      </>
    );
    await click("Add rows");
    expect(used).toHaveBeenCalled();
    expect(guide()).toBeTruthy();
  });
});
