import { ApiError, useApiFetch, useApiFetchBlob } from "./api-client";
import { explainError, needsMessage } from "./workbooks-v2-errors";

/**
 * CSV import for Workbooks V2 (WB2-020). The API checks everything; the checks here only let a person fix a problem
 * before sending.
 */
export const IMPORT_MAX_BYTES = 50 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 100_000;
export const MAX_COLUMN_NAME = 200;

export const DATA_TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "email", label: "Email" },
  { value: "url", label: "Web address" },
  { value: "linkedin_url", label: "LinkedIn URL" },
  { value: "domain", label: "Domain" },
  { value: "phone", label: "Phone" },
  { value: "date", label: "Date" },
  { value: "checkbox", label: "Checkbox" },
] as const;
export type DataType = (typeof DATA_TYPES)[number]["value"];
export const dataTypeLabel = (type: DataType) => DATA_TYPES.find((t) => t.value === type)?.label ?? type;

export const DEDUPE_OPTIONS = [
  { value: "email", label: "Email" },
  { value: "linkedin_url", label: "LinkedIn URL" },
  { value: "domain", label: "Domain" },
  { value: "none", label: "None (import every row)" },
] as const;
export type DedupeKey = (typeof DEDUPE_OPTIONS)[number]["value"];

/** The column types each key can be read from; the first is its own type. */
export const KEY_TYPES: Record<Exclude<DedupeKey, "none">, DataType[]> = {
  email: ["email", "text"],
  linkedin_url: ["linkedin_url", "url", "text"],
  domain: ["domain", "url", "text"],
};

export interface WorkbookListItem {
  id: string;
  name: string;
  rowCount: number;
  rowLimit: number;
}

export interface WorkbookColumn {
  id: string;
  name: string;
  type: string;
  hidden?: boolean;
  frozen?: boolean;
  width?: number;
  operation?: string | null;
  config: { dataType?: DataType } & Record<string, unknown>;
}

export interface CsvHeader {
  index: number;
  name: string;
  fits: DataType[];
  filled: number;
}

export type SuggestedTarget = { columnId: string } | { newColumn: { name: string; dataType: DataType } } | null;

/** What a Google Sheets preview says about recognising rows later. */
export interface SheetPreview {
  spreadsheetName: string;
  tabName: string;
  /** Per heading: whether it has a different value on every row; null where not checked. */
  unique: Array<boolean | null>;
  /** Set when this tab was imported into the workbook before: how rows are recognised is then fixed. */
  source: { id: string; idColumn: number | null; idHeading: string | null; identityColumnIds: string[] } | null;
}

export interface ImportPreview {
  headers: CsvHeader[];
  rows: Array<{ line: number; values: string[]; problem?: string }>;
  suggestions: Array<{ header: number; target: SuggestedTarget }>;
  sheet?: SheetPreview;
}

export type ImportStatus = "awaiting_confirmation" | "queued" | "processing" | "completed" | "failed" | "cancelled";

export interface WorkbookImport {
  id: string;
  workbookId: string;
  sourceType: "csv" | "list" | "smart_list" | "search" | "hubspot" | "salesforce" | "pipedrive" | "apollo" | "google_sheets";
  /** The list or smart list rows came from. */
  sourceName: string | null;
  /** Set when more matched than the workbook can hold, or (`source_limit`) than the source lets anyone read. */
  truncated: { matched: number; considered: number; reason?: "source_limit" } | null;
  status: ImportStatus;
  fileName: string;
  fileBytes: number;
  /** Google Sheets only: the tab being read. */
  sheet?: { sourceId: string | null; spreadsheetName: string; tabName: string; pull: boolean } | null;
  counts: { total: number; processed: number; imported: number; duplicates: number; skipped: number; failed: number; alreadyImported?: number };
  progress: number;
  background: boolean;
  error: { code: string; message: string } | null;
  report: { available: boolean; rows: number };
  preview: ImportPreview | null;
  createdAt: string;
}

export const STATUS_LABEL: Record<ImportStatus, string> = {
  awaiting_confirmation: "Waiting for you",
  queued: "Queued",
  processing: "Processing",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

/** What an import is called in lists and headings. */
export function importTitle(item: Pick<WorkbookImport, "sourceType" | "sourceName" | "fileName">): string {
  if (item.sourceType === "list") return `List: ${item.sourceName ?? "unnamed"}`;
  if (item.sourceType === "smart_list") return `Smart list: ${item.sourceName ?? "unnamed"}`;
  if (item.sourceType === "search") return "Search selection";
  return item.fileName;
}

export const isRunning = (status: ImportStatus) => status === "queued" || status === "processing";

/** Records read from a CRM or Apollo, whose fields are mapped to columns. */
export const isRecordImport = (item: Pick<WorkbookImport, "sourceType">) => ["hubspot", "salesforce", "pipedrive", "apollo"].includes(item.sourceType);

/** The server's reasons for refusing a request: each mapping problem if it listed them, else its message. */
export function refusalReasons(error: unknown, fallback: string): string[] {
  if (!error) return [];
  if (error instanceof ApiError) {
    const details = (error.body as { details?: { errors?: Array<{ message?: string }> } } | undefined)?.details;
    const listed = details?.errors?.flatMap((e) => (e.message ? [e.message] : []));
    if (listed?.length) return [...Array.from(new Set(listed.map(needsMessage))), "Fix this, then try again."];
  }
  return [explainError(error, fallback)];
}

/** Why a chosen file cannot be uploaded, or null. */
export function fileProblem(file: { name: string; size: number }): string | null {
  if (!/\.csv$/i.test(file.name)) return "Only CSV files can be imported. Choose a file ending in .csv.";
  if (file.size === 0) return "This file is empty. Choose a CSV file with a line of column names and at least one row.";
  if (file.size > IMPORT_MAX_BYTES) return "This file is larger than 50 MB. Split it into smaller files.";
  return null;
}

// ── Mapping ──────────────────────────────────────────────────────────────────

/** What a person has chosen to do with one column of the file. */
export type Choice = { kind: "skip" } | { kind: "existing"; columnId: string } | { kind: "new"; name: string; dataType: DataType };

export interface DedupeState {
  /** Null until the person picks one. */
  key: DedupeKey | null;
  /** Chosen by hand; otherwise the only column of the key's type is used. */
  header?: number;
}

export function initialChoices(preview: ImportPreview): Choice[] {
  return preview.headers.map((header) => {
    const target = preview.suggestions.find((s) => s.header === header.index)?.target;
    if (!target) return { kind: "skip" };
    if ("columnId" in target) return { kind: "existing", columnId: target.columnId };
    return { kind: "new", ...target.newColumn };
  });
}

export function targetType(choice: Choice, columns: WorkbookColumn[]): DataType | null {
  if (choice.kind === "new") return choice.dataType;
  if (choice.kind === "existing") {
    const column = columns.find((c) => c.id === choice.columnId);
    return column ? (column.config.dataType ?? "text") : null;
  }
  return null;
}

export interface MappingCheck {
  /** By file column. */
  columnErrors: Record<number, string>;
  /** Shown, but do not stop the import. */
  warnings: Record<number, string>;
  /** File columns that could hold the chosen key. */
  keyHeaders: number[];
  /** The column that will be used as the key. */
  keyHeader: number | null;
  /** Why the import cannot start yet, or null. */
  blocker: string | null;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** `strict`: a column type outside what the source field fits is refused, as the API does for a CRM. */
export function checkMapping(headers: CsvHeader[], choices: Choice[], columns: WorkbookColumn[], dedupe: DedupeState, strict = false): MappingCheck {
  const columnErrors: Record<number, string> = {};
  const warnings: Record<number, string> = {};
  const used = new Map<string, number>();
  const names: string[] = [];
  const mapped: Array<{ header: number; type: DataType }> = [];

  headers.forEach((header) => {
    const choice = choices[header.index] ?? { kind: "skip" };
    if (choice.kind === "skip") return;
    if (choice.kind === "existing") {
      if (used.has(choice.columnId)) {
        const name = columns.find((c) => c.id === choice.columnId)?.name ?? "that column";
        columnErrors[header.index] = `Another file column already goes into “${name}”.`;
        return;
      }
      used.set(choice.columnId, header.index);
    } else {
      if (!choice.name.trim()) {
        columnErrors[header.index] = "Name the new column.";
        return;
      }
      if (columns.some((c) => same(c.name, choice.name))) {
        columnErrors[header.index] = "The workbook already has a column with this name. Map to it, or use another name.";
        return;
      }
      if (names.some((n) => same(n, choice.name))) {
        columnErrors[header.index] = "Two new columns have this name.";
        return;
      }
      names.push(choice.name);
    }
    const type = targetType(choice, columns);
    if (!type) {
      columnErrors[header.index] = "This column no longer exists.";
      return;
    }
    if (strict && !header.fits.includes(type)) {
      columnErrors[header.index] = `This field can’t go into a ${dataTypeLabel(type).toLowerCase()} column. Choose a text column, or one that matches.`;
      return;
    }
    mapped.push({ header: header.index, type });
    if (header.filled > 0 && !header.fits.includes(type)) {
      warnings[header.index] = `Some values are not a valid ${dataTypeLabel(type).toLowerCase()}. Those rows will be skipped and listed in the report.`;
    }
  });

  const key = dedupe.key;
  const keyHeaders = key && key !== "none" ? mapped.filter((m) => KEY_TYPES[key].includes(m.type)).map((m) => m.header) : [];
  let keyHeader: number | null = null;
  if (key && key !== "none") {
    const exact = mapped.filter((m) => m.type === key).map((m) => m.header);
    if (dedupe.header !== undefined && keyHeaders.includes(dedupe.header)) keyHeader = dedupe.header;
    else if (exact.length === 1) keyHeader = exact[0]!;
  }

  let blocker: string | null = null;
  const label = DEDUPE_OPTIONS.find((o) => o.value === key)?.label;
  if (Object.keys(columnErrors).length) blocker = "Fix the highlighted columns.";
  else if (!mapped.length) blocker = "Choose at least one column to import.";
  else if (!key) blocker = "Choose how to find duplicates.";
  else if (key !== "none" && !keyHeaders.length) blocker = `Map a file column that holds the ${label}.`;
  else if (key !== "none" && keyHeader === null) blocker = `Choose which column holds the ${label}.`;
  return { columnErrors, warnings, keyHeaders, keyHeader, blocker };
}

type ConfirmColumn = { header: number; columnId: string } | { header: number; newColumn: { name: string; dataType: DataType } };

/** A column that looks like an identifier and differs on every row, to suggest for recognising rows. */
export function suggestedIdColumn(preview: ImportPreview): number | null {
  const sheet = preview.sheet;
  if (!sheet) return null;
  if (sheet.source) return sheet.source.idColumn;
  const found = preview.headers.find((h) => sheet.unique[h.index] === true && /(^|[^a-z])id($|[^a-z])|e-?mail|linkedin/i.test(h.name));
  return found ? found.index : null;
}

/** Why a tab imported before can't be confirmed as chosen, or null. */
export function identityProblem(preview: ImportPreview, choices: Choice[]): string | null {
  const source = preview.sheet?.source;
  if (!source) return null;
  if (source.idHeading !== null) {
    return source.idColumn === null ? `The tab no longer has the column “${source.idHeading}” that its rows are recognised by. Stop pulling from this tab, then import it again.` : null;
  }
  const filled = new Set(choices.flatMap((c) => (c.kind === "existing" ? [c.columnId] : [])));
  return source.identityColumnIds.every((id) => filled.has(id)) ? null : "Rows of this tab are recognised by the columns it filled first, so keep all of those mapped.";
}

export function confirmBody(choices: Choice[], dedupe: DedupeState, keyHeader: number | null, idColumn?: number | null) {
  return {
    ...(idColumn === undefined ? {} : { idColumn }),
    columns: choices.flatMap<ConfirmColumn>((choice, header) => {
      if (choice.kind === "existing") return [{ header, columnId: choice.columnId }];
      if (choice.kind === "new") return [{ header, newColumn: { name: choice.name.trim(), dataType: choice.dataType } }];
      return [];
    }),
    dedupe: dedupe.key === "none" || !dedupe.key ? { key: "none" as const } : { key: dedupe.key, header: keyHeader ?? undefined },
  };
}

export function useWorkbookImportApi() {
  const fetchApi = useApiFetch();
  const fetchBlob = useApiFetchBlob();
  const base = (workbookId: string) => `/api/v1/workbooks-v2/${workbookId}`;
  return {
    workbooks: () => fetchApi<{ data: WorkbookListItem[]; total: number }>("/api/v1/workbooks-v2?pageSize=100"),
    createWorkbook: (name: string) => fetchApi<{ data: WorkbookListItem }>("/api/v1/workbooks-v2", { method: "POST", body: JSON.stringify({ name }) }),
    columns: (workbookId: string) => fetchApi<{ data: { columns: WorkbookColumn[] } }>(base(workbookId)).then((r) => r.data.columns),
    upload: (workbookId: string, file: File) =>
      fetchApi<{ data: WorkbookImport }>(`${base(workbookId)}/imports`, {
        method: "POST",
        body: file,
        // The name goes in a header, percent-encoded, so it stays out of request URLs.
        headers: { "Content-Type": "text/csv", "X-File-Name": encodeURIComponent(file.name) },
      }).then((r) => r.data),
    list: (workbookId: string) => fetchApi<{ data: WorkbookImport[] }>(`${base(workbookId)}/imports`).then((r) => r.data),
    get: (workbookId: string, importId: string) => fetchApi<{ data: WorkbookImport }>(`${base(workbookId)}/imports/${importId}`).then((r) => r.data),
    confirm: (workbookId: string, importId: string, body: ReturnType<typeof confirmBody>) =>
      fetchApi<{ data: WorkbookImport }>(`${base(workbookId)}/imports/${importId}/confirm`, { method: "POST", body: JSON.stringify(body) }).then((r) => r.data),
    cancel: (workbookId: string, importId: string) => fetchApi<{ data: WorkbookImport }>(`${base(workbookId)}/imports/${importId}`, { method: "DELETE" }).then((r) => r.data),
    report: (workbookId: string, importId: string) => fetchBlob(`${base(workbookId)}/imports/${importId}/report`),
  };
}
