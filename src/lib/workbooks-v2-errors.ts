import { ApiError } from "./api-client";

/**
 * Workbooks V2's error messages (WB2-080; Workbooks PRD UX-5). Each says what happened, why where that is known and
 * safe to show, and what to do next. Every screen goes through here, so the same failure always reads the same way.
 *
 * The API's own sentence is used for the "why" only where it is one: never for a server failure it didn't describe,
 * and never when it looks like an internal detail.
 */
interface ErrorBody {
  code?: unknown;
  message?: unknown;
  details?: { requiredPermission?: unknown; available?: unknown; required?: unknown } | null;
}

const SETTINGS_CRM = "Check the connection in Settings → Integrations, then try again.";
const SETTINGS_APOLLO = "Check the Apollo connection in Settings → Integrations, then try again.";
const SETTINGS_SHEETS = "Check the Google Sheets connection in Settings → Integrations, then try again.";
const LATER = "Wait a minute, then try again.";
const FIX_FILE = "Correct the file, then upload it again.";
const PREVIEW_AGAIN = "Preview the run again and confirm what it shows.";
const ASK_ADMIN = "Ask a workspace owner or admin for access.";
export const BUY_CREDITS = "Buy credits in Settings → Workspace, or run fewer rows.";

/** What to do next, by the API's error code. */
const NEXT: Record<string, string> = {
  NOT_FOUND: "Reload the page. It may have been deleted or moved.",
  ACCESS_REVOKED: ASK_ADMIN,
  INSUFFICIENT_CREDITS: BUY_CREDITS,
  CREDIT_LIMIT_REACHED: "Ask a workspace admin to raise the monthly limit, then try again.",
  ROW_LIMIT_EXCEEDED: "Delete rows you don’t need, or add them to another workbook.",
  COLUMN_LIMIT_EXCEEDED: "Delete a column you don’t need, then try again.",
  COLUMN_IN_USE: "Update the column that depends on it, then try again.",
  COLUMN_ORDER_CONFLICT: "Reload the page, then move the column again.",
  COLUMN_ORDER_INVALID: "Freeze or unfreeze the column from the Columns button.",
  COLUMN_NOT_RUNNABLE: "Choose an enrichment, AI or action column.",
  UNKNOWN_COLUMN: "Reload the page and choose the column again.",
  INCOMPATIBLE_COLUMN: "Paste into a column of the right type, or make a new one.",
  NOT_AN_INPUT_COLUMN: "Select an input column and try again.",
  INVALID_CELL_VALUE: "Correct the value and save it again.",
  INVALID_COLUMN_CONFIG: "Fix the column settings, then try again.",
  VIEW_NAME_TAKEN: "Choose another name.",
  VIEW_LIMIT_EXCEEDED: "Delete a saved view you don’t need, then try again.",
  RESTORE_WINDOW_EXPIRED: "It can no longer be restored. Create a new workbook instead.",
  WORKBOOK_NOT_DELETED: "Reload the page to see its current state.",
  ROWS_CHANGED: "Check where you want to paste, then paste again.",
  NOTHING_TO_RUN: "Choose other rows, or check why rows are skipped in the preview.",
  NO_PROVIDERS: "Turn on a source in column settings, or connect your own key in Settings → Data providers.",
  PREVIEW_STALE: PREVIEW_AGAIN,
  PREVIEW_REQUIRED: PREVIEW_AGAIN,
  CONFIRMATION_REQUIRED: PREVIEW_AGAIN,
  CONFIRMATION_INVALID: PREVIEW_AGAIN,
  CONFIRMATION_EXPIRED: PREVIEW_AGAIN,
  CONFIRMATION_STALE: PREVIEW_AGAIN,
  CONFIRMATION_USED: "Open Runs to see the run it started.",
  OVERWRITE_CONFIRMATION_REQUIRED: "Tick the confirmation in the preview, then start the run.",
  RUN_ALREADY_ACTIVE: "Open Runs to follow, resume or cancel it.",
  RUN_STATE_CONFLICT: "Open Runs to see its current state.",
  RUNS_UNAVAILABLE: "Nothing was started or charged. Try again later, or contact Skout support.",
  DEPENDENCY_CYCLE: "Change which columns it reads in column settings, then try again.",
  AI_UNAVAILABLE: "Ask your workspace admin to contact Skout support.",
  AI_ALLOWANCE_REQUIRED: "Wait until next month, or ask a workspace owner to change the plan in Settings → Workspace.",
  ACTION_UNAVAILABLE: "Check the column’s settings, then try again.",
  WEBHOOK_URL_NOT_ALLOWED: "Enter a public HTTPS address in the column’s settings.",
  CRM_NOT_AVAILABLE: "Ask a workspace owner to check the plan in Settings → Workspace.",
  CRM_NOT_CONNECTED: SETTINGS_CRM,
  CRM_CONNECTION_REQUIRED: SETTINGS_CRM,
  CRM_RECONNECT_REQUIRED: SETTINGS_CRM,
  CRM_SCOPE_MISSING: "Reconnect it in Settings → Integrations and allow the access it asks for.",
  CRM_ACCOUNT_CHANGED: "Check which account is connected in Settings → Integrations, then start again.",
  CRM_UNAVAILABLE: SETTINGS_CRM,
  CRM_RATE_LIMITED: LATER,
  CRM_QUERY_REJECTED: "Change the filters, then try again.",
  CRM_UNKNOWN_FIELD: "Choose the fields again.",
  CRM_UNKNOWN_VIEW: "Choose the list again.",
  CRM_INVALID_FILTER: "Correct the filter, then try again.",
  CRM_PROVIDER_UNAVAILABLE: "Choose HubSpot or Pipedrive instead.",
  // A record type Skout cannot handle yet. Nothing about the plan or the connection changes it, so neither is suggested.
  CRM_OBJECT_UNAVAILABLE: "Choose contacts instead.",
  INVALID_CRM_MAPPING: "Correct the field mapping in the column’s settings.",
  APOLLO_NOT_CONNECTED: SETTINGS_APOLLO,
  APOLLO_RECONNECT_REQUIRED: SETTINGS_APOLLO,
  APOLLO_SCOPE_MISSING: SETTINGS_APOLLO,
  APOLLO_UNAVAILABLE: SETTINGS_APOLLO,
  APOLLO_CONNECTION_CHANGED: "Cancel this preview and make a new one.",
  APOLLO_RATE_LIMITED: LATER,
  APOLLO_UNKNOWN_FIELD: "Choose the fields again.",
  APOLLO_UNKNOWN_LIST: "Choose the list again.",
  APOLLO_UNKNOWN_STAGE: "Choose the contact stage again.",
  APOLLO_SEARCH_REJECTED: "Change the search, then try again.",
  SHEETS_NOT_CONFIGURED: "Ask your workspace admin to contact Skout support.",
  SHEETS_NOT_CONNECTED: SETTINGS_SHEETS,
  SHEETS_RECONNECT_REQUIRED: SETTINGS_SHEETS,
  SHEETS_SCOPE_MISSING: SETTINGS_SHEETS,
  SHEETS_CONNECTION_CHANGED: "Cancel this preview and make a new one.",
  SHEETS_NO_ACCESS: "Ask the sheet’s owner to share it with your Google account.",
  SHEETS_NOT_YOURS: "Preview the sheet with your own Google connection.",
  SHEETS_SPREADSHEET_NOT_FOUND: "Check the link and that the sheet still exists.",
  SHEETS_TAB_NOT_FOUND: "Choose a tab again.",
  SHEETS_INVALID_LINK: "Paste the sheet’s link again.",
  SHEETS_REJECTED: SETTINGS_SHEETS,
  SHEETS_RATE_LIMITED: LATER,
  SHEETS_UNAVAILABLE: SETTINGS_SHEETS,
  SHEET_INVALID: "Correct the sheet, then try again.",
  SHEET_IDENTITY_CHANGED: "Stop pulling from this tab, then import it again.",
  SHEET_IMPORT_RUNNING: "Wait for it to finish.",
  // A deletion stopped it; the reason already says what importing again does.
  PERSON_DELETED: "If you import again, it is a new import and adds what the source holds then.",
  COLUMN_OPERATION_UNAVAILABLE: "Choose another kind of column.",
  SHEET_MAPPING_CHANGED: "Stop pulling from this tab, then import it again.",
  FILE_TOO_LARGE: "Split it into smaller files and upload them one at a time.",
  UNSUPPORTED_FILE_TYPE: FIX_FILE,
  INVALID_CSV: FIX_FILE,
  UPLOAD_INTERRUPTED: "Check your connection and upload the file again.",
  INVALID_IMPORT_MAPPING: "Correct the column mapping, then confirm again.",
  IMPORT_STATE_CONFLICT: "Check Recent imports for its current state.",
  TOO_MANY_PENDING_IMPORTS: "Confirm or cancel an unfinished import first.",
  TOO_MANY_ROWS: "Add fewer rows at a time.",
  IMPORT_UNAVAILABLE: "Try again shortly, or add fewer rows at a time.",
  REPORT_NOT_AVAILABLE: "Run the import again if you need a new report.",
  NOTHING_TO_ADD: "Choose a source that has rows.",
  UNKNOWN_SOURCE: "Choose the source again.",
  SEARCH_UNAVAILABLE: LATER,
  PAGE_OUT_OF_RANGE: "Add all matches, or narrow the list.",
  // A file the server could not read as a CSV, and a sheet tab it could not read as rows.
  EMPTY_FILE: FIX_FILE,
  NOT_A_CSV: FIX_FILE,
  INVALID_ENCODING: "Save it as CSV with UTF-8 encoding, then upload it again.",
  INVALID_HEADERS: FIX_FILE,
  MALFORMED_CSV: FIX_FILE,
  NO_DATA_ROWS: "Add at least one row under the column names, then upload it again.",
  NO_HEADERS: "Correct the sheet, then try again.",
  TOO_LARGE: "Split it into smaller tabs, then try again.",
  TOO_MANY_COLUMNS: "Delete columns you don’t need from the sheet, then try again.",
  // The credit reservation a run holds no longer matches what it is doing.
  CHARGE_MISMATCH: "Open Runs and try the rows again. If it keeps happening, contact Skout support.",
  CHARGE_OVER_HOLD: "Open Runs and try the rows again. If it keeps happening, contact Skout support.",
  HOLD_RELEASED: "Open Runs and try the rows again. If it keeps happening, contact Skout support.",
  NOT_IMPLEMENTED: "It isn’t available yet. Ask Skout support if you need it.",
  EXPORTS_UNAVAILABLE: "Try again later, or export 10,000 rows or fewer.",
  EXPORT_NOT_READY: "Wait for it to finish, or export again if it failed.",
  EXPORT_EXPIRED: "Export the workbook again.",
  EXPORT_NEEDS_PERSON: "Sign in, then export again.",
  WORKBOOK_ARCHIVED: "Open Workbooks → Archived workbooks and convert it.",
  CONVERSION_UNAVAILABLE: "Try again shortly.",
  EXPORT_FINISHED: "Close this and open Export again to see it.",
  EXPORT_OUTGROWN: "Export again.",
  UNKNOWN_ROW: "Reload the page and tick the rows again.",
  WEBHOOK_EXISTS: "Regenerate its token if you need a new one.",
  DEDUPE_COLUMN_INVALID: "Choose the duplicate column again in the webhook settings.",
  TOO_MANY_SUBSCRIPTIONS: "Close other tabs with this workbook, then reload.",
  RATE_LIMITED: LATER,
  IDEMPOTENCY_KEY_REUSED: LATER,
};

/** Server failures whose sentence the API writes for people, so it can be shown. */
const DESCRIBED_FAILURES = new Set([
  "RUNS_UNAVAILABLE",
  "AI_UNAVAILABLE",
  "EXPORTS_UNAVAILABLE",
  "CONVERSION_UNAVAILABLE",
  "IMPORT_UNAVAILABLE",
  "SEARCH_UNAVAILABLE",
  "SHEETS_UNAVAILABLE",
  "SHEETS_NOT_CONFIGURED",
  "APOLLO_UNAVAILABLE",
  "CRM_UNAVAILABLE",
]);

/** Text that is a stack trace, a database or network error, or a credential. */
const INTERNAL =
  /\n\s*at |\bat \S+\.(ts|js):\d|node_modules|\bSQL\b|syntax error|violates .*constraint|duplicate key|relation "|column "[a-z_]+" |\bpg_|stack trace|Bearer\s+[A-Za-z0-9._-]{8,}|\bsk-[A-Za-z0-9]|api[_-]?key\s*[=:]|https?:\/\/(localhost|127\.|10\.|[^\s/]*internal)/i;
/** Error names are matched in their own case: “reconnect” holds “econn”. */
const THROWN = /\bE(CONN[A-Z]*|NOTFOUND|TIMEDOUT)\b|\b(Type|Reference|Syntax|Range)Error\b/;
/** A bare machine code instead of a sentence. */
const CODE_ONLY = /^[a-z0-9]+(_[a-z0-9]+)+$|^[A-Z0-9]+(_[A-Z0-9]+)+$/;
const GENERIC = /^(internal server error|bad request|not found|forbidden|unauthorized|request_error|request failed.*|failed to fetch)\.?$/i;

export function safeSentence(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const clean = text.trim();
  if (!clean || clean.length > 400 || INTERNAL.test(clean) || THROWN.test(clean) || CODE_ONLY.test(clean) || GENERIC.test(clean)) return null;
  return /[.!?…”"']$/.test(clean) ? clean : `${clean}.`;
}

const join = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" ");

/** A reason that already ends in an instruction to do it again, such as “Close the quote and upload the file again.” */
const INSTRUCTS = /\b(try|upload|preview|choose|start|import|save|check)\b[^.]{0,80}\bagain\b/i;

/**
 * `next` unless the reason already says it. Where to go in Settings is always added, as a reason rarely names the page.
 */
const unlessSaid = (why: string | null, next: string) => {
  if (!why) return next;
  if (why.toLowerCase().includes(next.toLowerCase().replace(/[.]$/, ""))) return null;
  return INSTRUCTS.test(why) && !next.includes("Settings") ? null : next;
};

/** `what` says what happened, as a sentence: "The rows could not be loaded." */
export function explainError(error: unknown, what: string): string {
  if (!(error instanceof ApiError)) {
    return join(what, "Skout couldn’t be reached.", "Check your internet connection, then try again.");
  }
  const body = (error.body ?? {}) as ErrorBody;
  const code = typeof body.code === "string" ? body.code : "";
  const said = safeSentence(body.message ?? error.message);
  const { status } = error;

  // A connected service refusing its own sign-in is not the person’s session ending.
  if (status === 401 && !NEXT[code]) return join(what, "Your session has ended.", "Sign in again, then retry.");
  if (code === "feature_disabled") return join(what, said, "Ask a workspace owner to check the plan in Settings → Workspace.");
  if (status === 403 && !NEXT[code]) {
    const needed = body.details?.requiredPermission;
    if (needed === "enrichment.run") return join(what, "You don’t have permission to run columns.", "Ask a workspace owner or admin to run it, or to give you access.");
    return join(what, "You don’t have permission to do this.", ASK_ADMIN);
  }
  if (code === "INSUFFICIENT_CREDITS") {
    const { available } = body.details ?? {};
    return join(what, typeof available === "number" ? `You have ${available.toLocaleString("en-US")} Data Credits, which isn’t enough.` : said, BUY_CREDITS);
  }
  const next = NEXT[code];
  if (status >= 500) {
    const why = DESCRIBED_FAILURES.has(code) ? said : null;
    return join(what, why ?? "Skout had a problem on its side.", unlessSaid(why, next ?? "Try again in a moment. If it keeps happening, contact Skout support."));
  }
  if (next) return join(what, said, unlessSaid(said, next));
  if (status === 402) return join(what, said, BUY_CREDITS);
  if (status === 404) return join(what, said, "Reload the page. It may have been deleted or moved.");
  if (status === 409) return join(what, said, "Reload the page, then try again.");
  if (status === 413) return join(what, said ?? "It is too large.", "Send less at a time.");
  if (status === 429) return join(what, said ?? "Too many requests were made.", unlessSaid(said, LATER));
  if (status === 400 || status === 422) return join(what, said, "Check what you entered, then try again.");
  return join(what, said, "Try again.");
}

const ARTICLE: Record<string, string> = {
  "company domain": "a company domain — add a Company domain column or map one in column settings",
  "company name": "a company name — add a Company column or map one in column settings",
  email: "an email address — add an Email column or map an existing one",
};

/**
 * A "Needs: …" reason as an instruction. Anything else comes back unchanged. In a grid cell the short form is kept
 * (PRD WF-4); this is for where there is room to say what to do.
 */
export function needsMessage(reason: string): string {
  const found = /^Needs:\s*(.+?)\.?$/i.exec(reason.trim());
  if (!found) return reason;
  const missing = found[1]!;
  const known = ARTICLE[missing.toLowerCase()];
  if (known === ARTICLE.email) return `This column needs ${known}.`;
  if (known) return `Needs ${known}.`;
  return `Needs ${missing} — add the missing column or map an existing one in column settings.`;
}

/** What to do about a paused run, from the reason the API stored with it. */
export function pauseHelp(reason: string): string {
  // The reason says "once it is fixed" without saying by whom.
  if (/AI service/i.test(reason)) return "This is a setting on Skout’s side: ask your workspace admin to contact Skout support.";
  if (/AI actions/i.test(reason)) return "Then choose Resume, or wait until next month.";
  // Many reasons already say what to do.
  if (/resume|cancel it/i.test(reason)) return "";
  if (/not enough data credits/i.test(reason)) return "Buy credits in Settings → Workspace, then choose Resume.";
  if (/limit/i.test(reason) && /credit|usage|monthly/i.test(reason)) return "Ask a workspace admin to raise the limit, then choose Resume.";
  if (/subscription/i.test(reason)) return "Ask a workspace owner to pay the bill in Settings → Workspace, then choose Resume.";
  if (/switched off|not available yet/i.test(reason)) return "Ask a workspace owner or Skout support, then choose Resume.";
  if (/reconnect|connection|hubspot/i.test(reason)) return "Check the connection in Settings, then choose Resume.";
  return "Fix the cause, then choose Resume, or cancel the run.";
}

const IMPORT_SOURCE: Array<[RegExp, string]> = [
  [/^CRM_/, SETTINGS_CRM],
  [/^APOLLO_/, SETTINGS_APOLLO],
  [/^SHEETS?_/, SETTINGS_SHEETS],
];

/** Why an import failed and how to retry it. */
export function importFailure(name: string, error: { code: string; message: string }): string {
  const why = safeSentence(error.message);
  const next = NEXT[error.code] ?? IMPORT_SOURCE.find(([match]) => match.test(error.code))?.[1] ?? "Check the file or source, then import it again.";
  return join(`The import of “${name}” failed.`, why, unlessSaid(why, next));
}

const OLD_REASONS: Record<string, string> = {
  workbook_not_found: "This workbook no longer exists. Create a new one in Workbooks.",
  ai_not_configured: "AI isn’t set up for this server. Ask your workspace admin to contact Skout support.",
  ai_empty_response: "The AI returned nothing. Run the column again.",
  column_failed: "This column failed for this row. Run it again.",
};
const OLD_FALLBACK = "Something went wrong. Run it again, and contact Skout support if it keeps happening.";

/**
 * A reason stored by the old Workbooks screen's runs and cells, in words. Those are whatever was thrown: a bare code, a
 * sentence, or text that names an outside service or quotes its answer. Only known reasons are passed on.
 */
export function oldWorkbookReason(stored: string | null | undefined): string {
  const text = stored?.trim() ?? "";
  if (Object.hasOwn(OLD_REASONS, text)) return OLD_REASONS[text]!;
  const missing = /^missing reference\(s\): ([A-Za-z0-9_, -]+)$/.exec(text);
  if (missing) return `A value this column reads is missing: ${missing[1]}. Fill it in, then run again.`;
  return OLD_FALLBACK;
}
