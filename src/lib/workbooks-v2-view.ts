import { useApiFetch } from "./api-client";
import type { WorkbookColumn, DataType } from "./workbooks-v2-import";
import { SOURCE_FILTERS } from "./workbooks-v2-grid";

/**
 * What a workbook is shown as: filters, sorting, search and hidden columns (WB2-072). Filtering, sorting and search
 * are always done by the API over every row; nothing here looks through loaded rows.
 */
export type CellState = "queued" | "running" | "found" | "not_found" | "skipped" | "error" | "needs_input";

export type RowFilter =
  | { type: "value"; columnId: string; op: string; value?: string | number | boolean | Array<string | number | boolean> }
  | { type: "state"; columnId?: string; states: CellState[] }
  | { type: "source"; sources: string[] };

export type RowSort = { columnId: string; direction: "asc" | "desc" } | { field: "position" | "createdAt" | "source"; direction: "asc" | "desc" };

export interface ViewSettings {
  filters: RowFilter[];
  sorts: RowSort[];
  hiddenColumns: string[];
}
export interface SavedView extends ViewSettings {
  id: string;
  name: string;
  updatedAt: string;
}
export interface RowsQuery {
  filters: RowFilter[];
  sorts: RowSort[];
  search: string;
}

export const MAX_FILTERS = 10;
export const MAX_LIST_VALUES = 100;
export const MAX_SORTS = 3;
export const SEARCH_DELAY_MS = 300;
export const EMPTY_VIEW: ViewSettings = { filters: [], sorts: [], hiddenColumns: [] };

/** Rows that are filtered, searched or sorted don't sit in the order they are stored in. */
export const isArranged = (query: RowsQuery) => query.filters.length > 0 || query.sorts.length > 0 || query.search.trim() !== "";
export const isNarrowed = (query: RowsQuery) => query.filters.length > 0 || query.search.trim() !== "";

export const OPERATORS = [
  { op: "contains", label: "contains", kinds: ["text"], needs: "text" },
  { op: "not_contains", label: "does not contain", kinds: ["text"], needs: "text" },
  { op: "equals", label: "is", kinds: ["text", "number", "date", "checkbox"], needs: "scalar" },
  { op: "not_equals", label: "is not", kinds: ["text", "number", "date", "checkbox"], needs: "scalar" },
  { op: "starts_with", label: "starts with", kinds: ["text"], needs: "text" },
  { op: "in", label: "is any of", kinds: ["text", "number"], needs: "list" },
  { op: "gt", label: "is more than", kinds: ["number", "date"], needs: "comparable" },
  { op: "gte", label: "is at least", kinds: ["number", "date"], needs: "comparable" },
  { op: "lt", label: "is less than", kinds: ["number", "date"], needs: "comparable" },
  { op: "lte", label: "is at most", kinds: ["number", "date"], needs: "comparable" },
  { op: "has_value", label: "has a value", kinds: ["text", "number", "date", "checkbox"], needs: "nothing" },
  { op: "is_empty", label: "is empty", kinds: ["text", "number", "date", "checkbox"], needs: "nothing" },
] as const;

export const CELL_STATES: Array<{ value: CellState; label: string }> = [
  { value: "found", label: "Found" },
  { value: "not_found", label: "Not found" },
  { value: "queued", label: "Queued" },
  { value: "running", label: "Running" },
  { value: "skipped", label: "Skipped" },
  { value: "needs_input", label: "Needs input" },
  { value: "error", label: "Error" },
];

export type FilterKind = "text" | "number" | "date" | "checkbox";

export function kindOf(column: WorkbookColumn | undefined): FilterKind {
  const type: DataType | undefined = column?.type === "input" ? column.config.dataType : undefined;
  return type === "number" || type === "date" || type === "checkbox" ? type : "text";
}

export const operatorsFor = (kind: FilterKind) => OPERATORS.filter((o) => (o.kinds as readonly string[]).includes(kind));

/** One filter as it is being written. `field` is a column id, "source", or "state". */
export interface FilterDraft {
  field: string;
  op: string;
  value: string;
  values: string[];
}

export const emptyDraft = (columns: WorkbookColumn[]): FilterDraft => ({ field: columns[0]?.id ?? "source", op: columns[0] ? operatorsFor(kindOf(columns[0]))[0]!.op : "", value: "", values: [] });

export function toDraft(filter: RowFilter): FilterDraft {
  if (filter.type === "source") return { field: "source", op: "", value: "", values: filter.sources };
  if (filter.type === "state") return { field: "state", op: "", value: filter.columnId ?? "", values: filter.states };
  return { field: filter.columnId, op: filter.op, value: Array.isArray(filter.value) ? filter.value.join(", ") : filter.value === undefined ? "" : String(filter.value), values: [] };
}

/** The filter a draft describes, or what is still missing from it. */
export function fromDraft(draft: FilterDraft, columns: WorkbookColumn[]): { filter: RowFilter } | { problem: string } {
  if (draft.field === "source") return draft.values.length ? { filter: { type: "source", sources: draft.values } } : { problem: "Choose at least one source." };
  if (draft.field === "state") {
    if (!draft.values.length) return { problem: "Choose at least one cell state." };
    return { filter: { type: "state", ...(draft.value ? { columnId: draft.value } : {}), states: draft.values as CellState[] } };
  }
  const column = columns.find((c) => c.id === draft.field);
  if (!column) return { problem: "Choose a column." };
  const kind = kindOf(column);
  const operator = operatorsFor(kind).find((o) => o.op === draft.op);
  if (!operator) return { problem: "Choose how to compare." };
  if (operator.needs === "nothing") return { filter: { type: "value", columnId: column.id, op: operator.op } };
  const text = draft.value.trim();
  if (!text) return { problem: `Enter a value for “${column.name}”.` };
  const base = { type: "value" as const, columnId: column.id, op: operator.op };
  if (operator.needs === "list") {
    const parts = text.split(",").map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return { problem: `Enter a value for “${column.name}”.` };
    if (parts.length > MAX_LIST_VALUES) return { problem: `Enter at most ${MAX_LIST_VALUES} values.` };
    if (kind !== "number") return { filter: { ...base, value: parts } };
    const numbers = parts.map(Number);
    return numbers.every(Number.isFinite) ? { filter: { ...base, value: numbers } } : { problem: `“${column.name}” holds numbers. Enter numbers separated by commas.` };
  }
  if (kind === "number") {
    const number = Number(text.replace(/,/g, ""));
    return Number.isFinite(number) ? { filter: { ...base, value: number } } : { problem: `“${column.name}” holds numbers. Enter a number.` };
  }
  if (kind === "date" && !/^\d{4}-\d{2}-\d{2}/.test(text)) return { problem: "Enter a date as YYYY-MM-DD." };
  if (kind === "checkbox") return { filter: { ...base, value: /^(true|yes|1)$/i.test(text) } };
  return { filter: { ...base, value: text } };
}

export function describeFilter(filter: RowFilter, columns: WorkbookColumn[]): string {
  const name = (id?: string) => columns.find((c) => c.id === id)?.name ?? "a removed column";
  if (filter.type === "source") return `Source is ${filter.sources.map((s) => SOURCE_FILTERS.find((f) => f.value === s)?.label ?? s).join(" or ")}`;
  if (filter.type === "state") return `${filter.columnId ? name(filter.columnId) : "Any cell"} is ${filter.states.map((s) => CELL_STATES.find((c) => c.value === s)?.label ?? s).join(" or ")}`;
  const operator = OPERATORS.find((o) => o.op === filter.op)?.label ?? filter.op;
  return [name(filter.columnId), operator, filter.value === undefined ? null : `“${Array.isArray(filter.value) ? filter.value.join(", ") : String(filter.value)}”`].filter(Boolean).join(" ");
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Whether what is shown differs from the saved view. */
export const viewChanged = (shown: ViewSettings, saved: ViewSettings) =>
  !same(shown.filters, saved.filters) || !same(shown.sorts, saved.sorts) || !same([...shown.hiddenColumns].sort(), [...saved.hiddenColumns].sort());

export const viewsKey = (workbookId: string) => ["workbooks-v2", workbookId, "views"] as const;

export function useViewsApi() {
  const fetchApi = useApiFetch();
  const base = (workbookId: string) => `/api/v1/workbooks-v2/${workbookId}/views`;
  return {
    list: (workbookId: string) => fetchApi<{ data: SavedView[] }>(base(workbookId)).then((r) => r.data),
    create: (workbookId: string, view: { name: string } & ViewSettings, key: string) =>
      fetchApi<{ data: SavedView }>(base(workbookId), { method: "POST", body: JSON.stringify(view), headers: { "Idempotency-Key": key } }).then((r) => r.data),
    update: (workbookId: string, viewId: string, patch: Partial<{ name: string } & ViewSettings>) =>
      fetchApi<{ data: SavedView }>(`${base(workbookId)}/${viewId}`, { method: "PATCH", body: JSON.stringify(patch) }).then((r) => r.data),
    remove: (workbookId: string, viewId: string) => fetchApi<{ data: { id: string } }>(`${base(workbookId)}/${viewId}`, { method: "DELETE" }),
  };
}
