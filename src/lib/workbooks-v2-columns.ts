import { useApiFetch } from "./api-client";
import { needsMessage } from "./workbooks-v2-errors";
import type { WorkbookColumn } from "./workbooks-v2-import";

/**
 * Setting up new columns (WB2-074). A column refers to another by its id; people only ever see and choose names. The
 * API checks every setting and reference; the checks here only let a person fix a problem before sending.
 */
/** The CRMs a Push to CRM column can write to (WB2-064). Salesforce has no connection in Skout yet. */
export const PUSH_CRMS = [
  { provider: "hubspot", label: "HubSpot", object: { contact: "Contacts", company: "Companies" } },
  { provider: "pipedrive", label: "Pipedrive", object: { contact: "People", company: "Organizations" } },
] as const;
export type PushCrm = (typeof PUSH_CRMS)[number]["provider"];

export interface ColumnRef {
  columnId: string;
  field?: string;
}

export const COMPANY_FIELDS = [
  { value: "industry", label: "Industry" },
  { value: "headcount", label: "Headcount" },
  { value: "location", label: "Location" },
  { value: "revenueBand", label: "Revenue band" },
  { value: "linkedinUrl", label: "LinkedIn URL" },
  { value: "description", label: "Description" },
] as const;
export const PROFILE_FIELDS = [
  { value: "title", label: "Job title" },
  { value: "seniority", label: "Seniority" },
  { value: "location", label: "Location" },
  { value: "currentCompany", label: "Current company" },
  { value: "startDate", label: "Start date" },
] as const;

export type InputRole = "fullName" | "firstName" | "lastName" | "companyDomain" | "companyName" | "linkedinUrl" | "email";
export const ROLE_LABEL: Record<InputRole, string> = {
  fullName: "Full name",
  firstName: "First name",
  lastName: "Last name",
  companyDomain: "Company domain",
  companyName: "Company name",
  linkedinUrl: "LinkedIn URL",
  email: "Email",
};

export const ENRICHMENTS = [
  { operation: "find_email", label: "Find work email", description: "Needs a LinkedIn URL, or a name and a company domain.", roles: ["linkedinUrl", "fullName", "firstName", "lastName", "companyDomain"] },
  { operation: "verify_email", label: "Verify email", description: "Checks whether an address can receive mail.", roles: ["email"] },
  { operation: "find_phone", label: "Find mobile or direct phone", description: "Needs a LinkedIn URL, or a name and a company domain.", roles: ["linkedinUrl", "fullName", "firstName", "lastName", "companyDomain"] },
  { operation: "company_data", label: "Company data", description: "Industry, size, location and more, from a company domain or name.", roles: ["companyDomain", "companyName"] },
  { operation: "linkedin_profile", label: "LinkedIn profile", description: "Job title, seniority and current company.", roles: ["linkedinUrl", "fullName", "firstName", "lastName", "companyName", "companyDomain"], offered: false },
  { operation: "company_domain", label: "Company domain from name", description: "Finds a company's website domain.", roles: ["companyName"], offered: false },
] as const satisfies ReadonlyArray<{ operation: string; label: string; description: string; roles: readonly InputRole[]; offered?: false }>;
export type EnrichmentOperation = (typeof ENRICHMENTS)[number]["operation"];

/**
 * The kinds of enrichment column that can be added. One that no data source can fill yet is not offered; columns of
 * that kind already in a workbook keep their settings and values. The API refuses new ones too
 * (`WORKBOOK_PROVIDERS_BY_OPERATION`): when it gets a source for one, remove `offered: false` here.
 */
export const OFFERED_ENRICHMENTS = ENRICHMENTS.filter((e) => !("offered" in e));
export const isOffered = (operation: string) => OFFERED_ENRICHMENTS.some((e) => e.operation === operation);

/**
 * What is still missing from an enrichment column's inputs, in the words the API uses; null when it can work. Said here
 * only so a person can fix it before saving: the API checks the same, and each row's inputs as it runs.
 */
export function inputsProblem(operation: EnrichmentOperation, inputs: Partial<Record<InputRole, ColumnRef>>): string | null {
  const hasName = Boolean(inputs.fullName) || Boolean(inputs.firstName && inputs.lastName);
  if (inputs.fullName && (inputs.firstName || inputs.lastName)) return "Choose either a full name, or a first and last name, not both.";
  if (Boolean(inputs.firstName) !== Boolean(inputs.lastName)) return "Choose both a first name and a last name.";
  const company = Boolean(inputs.companyDomain || inputs.companyName);
  if (operation === "find_email" || operation === "find_phone") {
    if (hasName && !inputs.companyDomain && !inputs.linkedinUrl) return needsMessage("Needs: company domain.");
    return inputs.linkedinUrl || (hasName && inputs.companyDomain) ? null : needsMessage("Needs: a LinkedIn URL, or a name and a company domain.");
  }
  if (operation === "linkedin_profile") return inputs.linkedinUrl || (hasName && company) ? null : needsMessage("Needs: a LinkedIn URL, or a name and a company.");
  if (operation === "company_data") return company ? null : needsMessage("Needs: a company domain or a company name.");
  if (operation === "verify_email") return inputs.email ? null : needsMessage("Needs: email.");
  return inputs.companyName ? null : needsMessage("Needs: company name.");
}

/** What a column's cells hold, for reading a value typed to compare them with. "unknown" is left to the API to judge. */
export function refKind(column: WorkbookColumn | undefined, field?: string): "text" | "number" | "date" | "checkbox" | "unknown" {
  if (!column) return "unknown";
  const config = column.config as { dataType?: string; output?: { type?: string; fields?: Array<{ name: string; type: string }> } };
  const named = (type: string | undefined) => (type === "number" ? "number" : type === "date" ? "date" : type === "checkbox" || type === "yes_no" ? "checkbox" : "text");
  if (column.type === "input") return named(config.dataType);
  if (column.type === "enrichment") return field === "headcount" ? "number" : field === "startDate" ? "date" : "text";
  if (column.type === "ai") return named(field ? config.output?.fields?.find((f) => f.name === field)?.type : config.output?.type);
  return "unknown";
}

export const FORMULAS = [
  { fn: "extract_domain", label: "Extract domain" },
  { fn: "split_name", label: "Split a name" },
  { fn: "join", label: "Join columns" },
  { fn: "change_case", label: "Change case" },
  { fn: "trim_clean", label: "Trim and clean" },
  { fn: "find_replace", label: "Find and replace" },
  { fn: "if_then_else", label: "If, then, else" },
  { fn: "number_format", label: "Format a number" },
  { fn: "date_part", label: "Part of a date" },
  { fn: "first_non_empty", label: "First value that isn't empty" },
  { fn: "regex_extract", label: "Extract with a pattern" },
] as const;
export type FormulaFn = (typeof FORMULAS)[number]["fn"];

export const ACTIONS = [
  { operation: "add_to_sequence", label: "Add to sequence", description: "Enrol each row's person in a sequence." },
  { operation: "add_to_list", label: "Add to list", description: "Add each row's person to a list." },
  { operation: "push_to_crm", label: "Push to CRM", description: "Create or update records in your CRM." },
  { operation: "send_to_webhook", label: "Send to webhook", description: "Send chosen values to a web address." },
] as const;
export type ActionOperation = (typeof ACTIONS)[number]["operation"];

export interface RefOption extends ColumnRef {
  key: string;
  /** What a person reads, e.g. `Company → Industry`. */
  label: string;
  /** What stands for it in a prompt, e.g. `Company.industry`. */
  token: string;
}

const fieldsOf = (column: WorkbookColumn): string[] | null => {
  const config = column.config as { fields?: unknown; output?: { type?: string; fields?: Array<{ name: string }> } };
  if (column.type === "enrichment" && (column.operation === "company_data" || column.operation === "linkedin_profile")) {
    const all = column.operation === "company_data" ? COMPANY_FIELDS : PROFILE_FIELDS;
    return Array.isArray(config.fields) ? (config.fields as string[]) : all.map((f) => f.value);
  }
  if (column.type === "ai" && config.output?.type === "fields") return (config.output.fields ?? []).map((f) => f.name);
  return null;
};

/** Everything a new column can read: each column, or each of its fields. Action results can't be read. */
export function refOptions(columns: WorkbookColumn[]): RefOption[] {
  const used = new Map<string, number>();
  return columns
    .filter((c) => c.type !== "action")
    .flatMap((column) => {
      // Two columns may share a name; their tokens must still differ.
      const base = column.name.replace(/[«»]/g, "").trim() || "Column";
      const seen = (used.get(base.toLowerCase()) ?? 0) + 1;
      used.set(base.toLowerCase(), seen);
      const name = seen > 1 ? `${base} (${seen})` : base;
      const fields = fieldsOf(column);
      if (!fields) return [{ key: column.id, columnId: column.id, label: name, token: name }];
      const words = [...COMPANY_FIELDS, ...PROFILE_FIELDS];
      return fields.map((field) => ({ key: `${column.id}.${field}`, columnId: column.id, field, label: `${name} → ${words.find((w) => w.value === field)?.label ?? field}`, token: `${name}.${field}` }));
    });
}

export const refKey = (ref: ColumnRef | undefined) => (ref ? (ref.field ? `${ref.columnId}.${ref.field}` : ref.columnId) : "");
export function refOf(options: RefOption[], key: string): ColumnRef | undefined {
  const found = options.find((o) => o.key === key);
  return found && { columnId: found.columnId, ...(found.field ? { field: found.field } : {}) };
}

/** A prompt as stored, with each reference shown as `«Column name»`. */
export function promptForEditing(prompt: string, options: RefOption[]): string {
  return prompt.replace(/\{\{([^{}]*)\}\}/g, (_whole, inner: string) => `«${options.find((o) => o.key.toLowerCase() === inner.trim().toLowerCase())?.token ?? "removed column"}»`);
}

/** A prompt as written, with each `«Column name»` turned into the reference the API stores. */
export function promptForSaving(text: string, options: RefOption[]): { prompt: string } | { problem: string } {
  if (text.includes("{{") || text.includes("}}")) return { problem: "Insert columns with “Insert column” or “/”, not with {{ }}." };
  let unknown: string | null = null;
  const prompt = text.replace(/«([^«»]*)»/g, (whole, token: string) => {
    const found = options.find((o) => o.token.toLowerCase() === token.trim().toLowerCase());
    if (!found) {
      unknown ??= token;
      return whole;
    }
    return `{{${found.key}}}`;
  });
  if (unknown !== null) return { problem: `There is no column called “${unknown}”. Insert it again with “Insert column”.` };
  if (/[«»]/.test(prompt)) return { problem: "A column reference is incomplete. Insert it again with “Insert column”." };
  return { prompt };
}

export const columnNameTaken = (name: string, columns: WorkbookColumn[]) => columns.some((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());

export interface AiTemplate {
  key: string;
  name: string;
  description: string;
  config: { prompt: string; output: AiOutput; webResearch: boolean; template: string };
  slots: Array<{ key: string; label: string; columnId: string | null }>;
  ready: boolean;
}
export type AiOutput =
  | { type: "text" | "number" | "yes_no" }
  | { type: "category"; options: string[] }
  | { type: "fields"; fields: Array<{ name: string; type: "text" | "number" | "yes_no"; description?: string }> };

export interface AiTestResult {
  rows: Array<{ rowId: number; status: "ok" | "error"; output?: unknown; error?: string; researched: boolean; sources: string[] }>;
  passedOver: { missingInput: number; condition: number; suppressed: number };
  used: { aiActions: number; premiumAiActions: number };
  remaining: { aiActions: number; premiumAiActions: number };
}

export interface InputSuggestion {
  inputs: Partial<Record<InputRole, ColumnRef>>;
  ambiguous: Array<{ role: InputRole; label: string; columnIds: string[] }>;
}

export interface CrmTarget {
  requiredFields: string[][];
  fields: Array<{ name: string; label: string; type: string }>;
}

export interface Named {
  id: string;
  name: string;
}

export function useColumnToolsApi() {
  const fetchApi = useApiFetch();
  const base = (workbookId: string) => `/api/v1/workbooks-v2/${workbookId}`;
  return {
    suggestions: (workbookId: string, operation: EnrichmentOperation) => fetchApi<{ data: InputSuggestion }>(`${base(workbookId)}/columns/input-suggestions?operation=${operation}`).then((r) => r.data),
    aiTemplates: (workbookId: string) => fetchApi<{ data: AiTemplate[] }>(`${base(workbookId)}/ai-templates`).then((r) => r.data),
    aiTest: (workbookId: string, config: Record<string, unknown>) => fetchApi<{ data: AiTestResult }>(`${base(workbookId)}/ai-test`, { method: "POST", body: JSON.stringify({ config }) }).then((r) => r.data),
    crmTarget: (workbookId: string, provider: PushCrm, object: "contact" | "company") => fetchApi<{ data: CrmTarget }>(`${base(workbookId)}/crm-targets/${provider}/${object}`).then((r) => r.data),
    sequences: () => fetchApi<{ data: Named[] }>("/api/v1/sequences").then((r) => r.data),
    lists: () => fetchApi<{ data: Named[] }>("/api/v1/lists").then((r) => r.data),
  };
}
