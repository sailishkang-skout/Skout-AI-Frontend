import { useColumnToolsApi, type ColumnRef } from "./workbooks-v2-columns";
import { useWorkbooksV2Api, type NewColumn } from "./workbooks-v2";

/**
 * Workbook templates (WB2-079; Workbooks PRD UX-4): ordinary workbooks with ordinary columns, made through the same
 * APIs a person uses, so everything in them can be changed. They hold no rows and nothing in them has run.
 */
type Made = Record<string, string>;
interface Step {
  /** Names the column for later steps. */
  as: string;
  column: (made: Made, tools: { aiTemplate: (key: string) => Promise<{ prompt: string; output: unknown; webResearch: boolean }> }) => NewColumn | Promise<NewColumn>;
}
export interface WorkbookTemplate {
  key: "find_emails" | "enrich_companies" | "outbound";
  name: string;
  description: string;
  columns: Step[];
}

const input = (as: string, name: string, dataType = "text"): Step => ({ as, column: () => ({ name, type: "input", config: { dataType } }) });
const ref = (made: Made, as: string, field?: string): ColumnRef => ({ columnId: made[as]!, ...(field ? { field } : {}) });
const PERSON: Step[] = [input("first", "First name"), input("last", "Last name")];
const findEmail: Step = {
  as: "email",
  column: (made) => ({
    name: "Work email",
    type: "enrichment",
    operation: "find_email",
    config: { inputs: { firstName: ref(made, "first"), lastName: ref(made, "last"), companyDomain: ref(made, "domain"), linkedinUrl: ref(made, "linkedin") } },
  }),
};

export const TEMPLATES: WorkbookTemplate[] = [
  {
    key: "find_emails",
    name: "Find emails for a list of people",
    description: "Columns for names, company domains and LinkedIn URLs, and one that finds each person’s work email.",
    columns: [...PERSON, input("domain", "Company domain", "domain"), input("linkedin", "LinkedIn URL", "linkedin_url"), findEmail],
  },
  {
    key: "enrich_companies",
    name: "Enrich a list of companies",
    description: "Columns for company names and domains, and one that returns industry, headcount, location and more.",
    columns: [
      input("company", "Company"),
      input("domain", "Company domain", "domain"),
      {
        as: "data",
        column: (made) => ({
          name: "Company data",
          type: "enrichment",
          operation: "company_data",
          config: { inputs: { companyName: ref(made, "company"), companyDomain: ref(made, "domain") }, fields: ["industry", "headcount", "location", "revenueBand", "linkedinUrl", "description"] },
        }),
      },
    ],
  },
  {
    key: "outbound",
    name: "Build a personalised outbound list",
    description: "People and their companies, work emails, company data, and an AI-written opening line for each.",
    columns: [
      ...PERSON,
      input("company", "Company"),
      input("domain", "Company domain", "domain"),
      input("linkedin", "LinkedIn URL", "linkedin_url"),
      findEmail,
      {
        as: "data",
        column: (made) => ({
          name: "Company data",
          type: "enrichment",
          operation: "company_data",
          config: { inputs: { companyName: ref(made, "company"), companyDomain: ref(made, "domain") }, fields: ["industry", "description"] },
        }),
      },
      {
        as: "line",
        column: async (made, { aiTemplate }) => {
          // The API's own first-line template, with its description slot pointed at the company data column.
          const template = await aiTemplate("first_line");
          const prompt = template.prompt.replace("[Company description]", `{{${made.data}.description}}`);
          return { name: "First line", type: "ai", config: { prompt, output: template.output, webResearch: template.webResearch, template: "first_line" } };
        },
      },
    ],
  },
];

export function useCreateFromTemplate() {
  const api = useWorkbooksV2Api();
  const tools = useColumnToolsApi();
  /** Makes the workbook and its columns. If a column is refused, the half-made workbook is deleted and nothing is left. */
  return async (template: WorkbookTemplate, name: string, key: string) => {
    const workbook = await api.create(name, key);
    try {
      const made: Made = {};
      const helpers = {
        aiTemplate: async (templateKey: string) => {
          const found = (await tools.aiTemplates(workbook.id)).find((t) => t.key === templateKey);
          if (!found) throw new Error("The AI template this needs is not available.");
          return found.config;
        },
      };
      for (let i = 0; i < template.columns.length; i++) {
        const step = template.columns[i]!;
        made[step.as] = (await api.addColumn(workbook.id, await step.column(made, helpers), `${key}-${i}`)).data.id;
      }
      return workbook;
    } catch (error) {
      await api.remove(workbook.id).catch(() => {});
      throw error;
    }
  };
}
