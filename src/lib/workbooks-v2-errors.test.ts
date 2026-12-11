import { describe, expect, it } from "vitest";
import { ApiError } from "./api-client";
import { explainError, importFailure, needsMessage, oldWorkbookReason, pauseHelp, safeSentence } from "./workbooks-v2-errors";

const WHAT = "The run could not be started.";
const api = (status: number, body: Record<string, unknown> = {}, message = "x") => new ApiError(message, status, body);
const said = (status: number, code: string, message: string, details?: unknown) => explainError(api(status, { code, message, details }), WHAT);
/** Every message opens with what happened and ends telling the person to do something. */
const ACTION =
  /\b(add|ask|buy|check|choose|correct|delete|freeze|export|fix|open|paste|preview|reload|regenerate|run|select|send|sign|split|stop|try|turn|update|upload|wait|change|confirm|cancel|enter|tick|download|map|paste|close|reconnect|retry|create|go|contact|preview|paste|keep|reopen|look)\b/i;

/** The codes the Workbooks V2 API answers with, and the status each comes with. */
const CODES: Array<[number, string[]]> = [
  [402, ["INSUFFICIENT_CREDITS"]],
  [403, ["ACCESS_REVOKED", "CRM_NOT_AVAILABLE", "SHEETS_NOT_YOURS", "EXPORT_NEEDS_PERSON"]],
  [404, ["NOT_FOUND", "REPORT_NOT_AVAILABLE"]],
  [409, ["COLUMN_IN_USE", "COLUMN_ORDER_CONFLICT", "PREVIEW_STALE", "CONFIRMATION_STALE", "CONFIRMATION_USED", "RUN_ALREADY_ACTIVE", "RUN_STATE_CONFLICT", "VIEW_NAME_TAKEN", "WORKBOOK_NOT_DELETED", "IMPORT_STATE_CONFLICT", "ROWS_CHANGED", "EXPORT_NOT_READY", "APOLLO_CONNECTION_CHANGED", "SHEETS_CONNECTION_CHANGED", "SHEET_IDENTITY_CHANGED", "SHEET_IMPORT_RUNNING", "SHEET_MAPPING_CHANGED", "WEBHOOK_EXISTS", "CREDIT_LIMIT_REACHED", "CRM_RECONNECT_REQUIRED", "SHEETS_NOT_CONNECTED"]],
  [410, ["RESTORE_WINDOW_EXPIRED", "EXPORT_EXPIRED"]],
  [413, ["FILE_TOO_LARGE", "TOO_MANY_ROWS", "PAYLOAD_TOO_LARGE"]],
  [415, ["UNSUPPORTED_FILE_TYPE"]],
  [422, ["ROW_LIMIT_EXCEEDED", "COLUMN_LIMIT_EXCEEDED", "COLUMN_ORDER_INVALID", "COLUMN_NOT_RUNNABLE", "UNKNOWN_COLUMN", "INCOMPATIBLE_COLUMN", "NOT_AN_INPUT_COLUMN", "INVALID_CELL_VALUE", "INVALID_COLUMN_CONFIG", "VIEW_LIMIT_EXCEEDED", "NOTHING_TO_RUN", "NO_PROVIDERS", "PREVIEW_REQUIRED", "CONFIRMATION_REQUIRED", "CONFIRMATION_INVALID", "CONFIRMATION_EXPIRED", "OVERWRITE_CONFIRMATION_REQUIRED", "DEPENDENCY_CYCLE", "ACTION_UNAVAILABLE", "AI_ALLOWANCE_REQUIRED", "WEBHOOK_URL_NOT_ALLOWED", "CRM_CONNECTION_REQUIRED", "CRM_PROVIDER_UNAVAILABLE", "INVALID_CRM_MAPPING", "CRM_UNKNOWN_FIELD", "CRM_UNKNOWN_VIEW", "CRM_INVALID_FILTER", "APOLLO_UNKNOWN_LIST", "APOLLO_UNKNOWN_STAGE", "APOLLO_UNKNOWN_FIELD", "APOLLO_SEARCH_REJECTED", "SHEETS_NO_ACCESS", "SHEETS_INVALID_LINK", "SHEET_INVALID", "INVALID_CSV", "INVALID_IMPORT_MAPPING", "NOTHING_TO_ADD", "UNKNOWN_SOURCE", "PAGE_OUT_OF_RANGE", "DEDUPE_COLUMN_INVALID", "VALIDATION_FAILED"]],
  [429, ["TOO_MANY_PENDING_IMPORTS", "TOO_MANY_SUBSCRIPTIONS", "RATE_LIMITED", "CRM_RATE_LIMITED", "APOLLO_RATE_LIMITED", "SHEETS_RATE_LIMITED"]],
  [503, ["RUNS_UNAVAILABLE", "AI_UNAVAILABLE", "EXPORTS_UNAVAILABLE", "IMPORT_UNAVAILABLE", "SEARCH_UNAVAILABLE", "SHEETS_UNAVAILABLE", "APOLLO_UNAVAILABLE", "CRM_UNAVAILABLE"]],
];

describe("error messages", () => {
  it.each(CODES.flatMap(([status, codes]) => codes.map((code) => [code, status] as const)))("%s says what happened, why, and what to do", (code, status) => {
    const message = said(status, code, "This is why.");
    expect(message.startsWith(WHAT)).toBe(true);
    const rest = message.slice(WHAT.length);
    expect(rest).toMatch(ACTION);
    expect(message).not.toContain(code);
  });

  it.each([400, 401, 402, 403, 404, 409, 413, 422, 429, 500, 502, 503, 504, 418])("a %s with nothing else still says what to do", (status) => {
    const message = explainError(api(status, {}, "x_y"), WHAT);
    expect(message.slice(WHAT.length)).toMatch(ACTION);
    expect(message).not.toContain("x_y");
  });

  it("keeps the API's reason", () => {
    expect(said(422, "ROW_LIMIT_EXCEEDED", "This workbook already holds its limit of 100,000 rows.")).toBe(
      `${WHAT} This workbook already holds its limit of 100,000 rows. Delete rows you don’t need, or add them to another workbook.`
    );
  });

  it("gives the balance and the choices when credits run short", () => {
    expect(said(402, "INSUFFICIENT_CREDITS", "Not enough.", { available: 1250 })).toBe(`${WHAT} You have 1,250 Data Credits, which isn’t enough. Buy credits in Settings → Workspace, or run fewer rows.`);
    expect(said(409, "CREDIT_LIMIT_REACHED", "The monthly limit of 25 is reached.")).toContain("Ask a workspace admin to raise the monthly limit");
  });

  it("says who can give access", () => {
    expect(explainError(api(403, { details: { requiredPermission: "enrichment:capture" } }), WHAT)).toBe(`${WHAT} You don’t have permission to do this. Ask a workspace owner or admin for access.`);
    expect(explainError(api(403, { details: { requiredPermission: "enrichment.run" } }), WHAT)).toContain("permission to run columns. Ask a workspace owner or admin");
    expect(explainError(api(403, { code: "feature_disabled", message: "Workbooks V2 (beta) isn't included in this workspace's plan." }), WHAT)).toContain("Ask a workspace owner to check the plan");
  });

  it.each([
    ["CRM_RECONNECT_REQUIRED", "Settings → Integrations"],
    ["CRM_NOT_CONNECTED", "Settings → Integrations"],
    ["APOLLO_RECONNECT_REQUIRED", "Settings → Integrations"],
    ["SHEETS_RECONNECT_REQUIRED", "Settings → Integrations"],
    ["NO_PROVIDERS", "Settings → Data providers"],
  ])("sends a connection problem (%s) to %s", (code, where) => {
    for (const status of [401, 409, 422]) expect(said(status, code, "The connection stopped working.")).toContain(where);
  });

  it("tells an ended session from a network failure", () => {
    expect(explainError(api(401), WHAT)).toContain("Sign in again");
    expect(explainError(new TypeError("Failed to fetch http://127.0.0.1:3001"), WHAT)).toBe(`${WHAT} Skout couldn’t be reached. Check your internet connection, then try again.`);
  });

  it.each([
    "TypeError: Cannot read properties of undefined\n    at run (/srv/app/dist/x.js:10:2)",
    'duplicate key value violates unique constraint "workbooks_pkey"',
    'relation "workbook_rows" does not exist',
    'column "workspace_id" does not exist',
    "connect ECONNREFUSED 10.0.0.4:5432",
    "Authorization: Bearer abcdefgh12345678",
    "bad key sk-live-123",
    "api_key=abc123 rejected",
    "GET https://billing.internal/charge failed",
    "workbook_not_found",
    "Internal Server Error",
    "a".repeat(500),
  ])("never shows an internal detail: %s", (detail) => {
    for (const status of [400, 422, 500, 503]) {
      const message = explainError(api(status, { message: detail }, detail), WHAT);
      expect(message).not.toContain(detail.slice(0, 24));
      expect(message.slice(WHAT.length)).toMatch(ACTION);
    }
  });

  it("does not take “reconnect” for a network error", () => {
    expect(safeSentence("Reconnect HubSpot to continue.")).toBe("Reconnect HubSpot to continue.");
  });

  it("shows a server failure's reason only where the API wrote it for people", () => {
    expect(said(503, "RUNS_UNAVAILABLE", "Running columns is not available yet.")).toBe(`${WHAT} Running columns is not available yet. Nothing was started or charged. Try again later, or contact Skout support.`);
    expect(explainError(api(500, { message: "The shard rebalanced mid-write." }), WHAT)).toBe(`${WHAT} Skout had a problem on its side. Try again in a moment. If it keeps happening, contact Skout support.`);
  });

  it("does not repeat a next step the reason already gives", () => {
    expect(said(503, "EXPORTS_UNAVAILABLE", "Try again later, or export 10,000 rows or fewer.").match(/Try again later/g)).toHaveLength(1);
  });

  it("adds no second instruction to a reason that already gives one, but still names the Settings page", () => {
    expect(said(422, "INVALID_CSV", "A quote is never closed. Close the quote and upload the file again.")).toBe(`${WHAT} A quote is never closed. Close the quote and upload the file again.`);
    expect(said(422, "APOLLO_RECONNECT_REQUIRED", "Save the key and try again.")).toContain("Settings → Integrations");
  });

  it.each([
    ["Needs: company domain", "Needs a company domain — add a Company domain column or map one in column settings."],
    ["Needs: email.", "This column needs an email address — add an Email column or map an existing one."],
    ["Needs: company name", "Needs a company name — add a Company column or map one in column settings."],
    ["Needs: a LinkedIn URL, or a name and a company domain.", "Needs a LinkedIn URL, or a name and a company domain — add the missing column or map an existing one in column settings."],
    ["Something else", "Something else"],
  ])("turns “%s” into an instruction", (from, to) => expect(needsMessage(from)).toBe(to));

  it.each([
    ["Not enough Data Credits for the next rows of this run.", "Buy credits in Settings → Workspace, then choose Resume."],
    ["This member has reached their monthly workbook limit of 25 credits.", "Ask a workspace admin to raise the limit, then choose Resume."],
    ["This workspace has an unpaid subscription bill, so it can't use credits.", "Ask a workspace owner to pay the bill in Settings → Workspace, then choose Resume."],
    ["Workbooks V2 is switched off for this workspace.", "Ask a workspace owner or Skout support, then choose Resume."],
    ["HubSpot no longer accepts the connection. Reconnect it in Settings, then resume.", ""],
    ["The person who started this run may no longer run columns. Cancel it and start a new one.", ""],
    ["Something unforeseen.", "Fix the cause, then choose Resume, or cancel the run."],
  ])("says what to do about a run paused with “%s”", (reason, help) => expect(pauseHelp(reason)).toBe(help));

  it("names the import that failed and how to retry", () => {
    expect(importFailure("leads.csv", { code: "IMPORT_FAILED", message: "The import stopped because of a problem on our side." })).toBe(
      "The import of “leads.csv” failed. The import stopped because of a problem on our side. Check the file or source, then import it again."
    );
    expect(importFailure("HubSpot contacts", { code: "CRM_RECONNECT_REQUIRED", message: "Access expired." })).toContain("Settings → Integrations");
    expect(importFailure("Targets", { code: "X", message: 'duplicate key value violates unique constraint "x"' })).toBe("The import of “Targets” failed. Check the file or source, then import it again.");
  });
});

describe("errors added for WB2-080", () => {
  const refused = (code: string, status: number, message = "It was refused.") => explainError(new ApiError(message, status, { code, message }), "It failed.");

  it.each([
    ["EMPTY_FILE", "Correct the file, then upload it again."],
    ["NOT_A_CSV", "Correct the file, then upload it again."],
    ["INVALID_HEADERS", "Correct the file, then upload it again."],
    ["INVALID_ENCODING", "Save it as CSV with UTF-8 encoding"],
    ["MALFORMED_CSV", "Correct the file, then upload it again."],
    ["NO_DATA_ROWS", "Add at least one row under the column names"],
    ["NO_HEADERS", "Correct the sheet, then try again."],
    ["TOO_LARGE", "Split it into smaller tabs"],
    ["TOO_MANY_COLUMNS", "Delete columns you don’t need"],
    ["CHARGE_MISMATCH", "contact Skout support"],
    ["CHARGE_OVER_HOLD", "contact Skout support"],
    ["HOLD_RELEASED", "contact Skout support"],
  ])("says what to do about %s", (code, next) => {
    expect(refused(code, 422)).toContain(next);
  });

  it("says who can fix a run paused for AI access or allowance", () => {
    expect(pauseHelp("The AI service refused Skout's access. Resume once it is fixed.")).toContain("contact Skout support");
    expect(pauseHelp("This workspace has used all 10 AI actions for 2026-12. Ask an admin to raise the plan limit.")).toContain("Resume");
  });

  it.each([
    ["workbook_not_found", "no longer exists"],
    ["ai_not_configured", "contact Skout support"],
    ["missing reference(s): company_name", "missing: company_name"],
    ["column_failed", "Run it again"],
  ])("puts the old screen's stored reason %s in words", (stored, words) => {
    expect(oldWorkbookReason(stored)).toContain(words);
  });

  it.each([
    "Hunter returned 401: invalid api_key sk-live-123456789",
    "TypeError: Cannot read properties of undefined\n    at run (/app/src/x.ts:4:2)",
    "duplicate key value violates unique constraint \"x_pkey\"",
    "connect ECONNREFUSED 10.0.0.5:5432",
    "https://internal.skout/secret failed",
    "",
  ])("never shows other stored text: %j", (stored) => {
    const shown = oldWorkbookReason(stored);
    expect(shown).toBe("Something went wrong. Run it again, and contact Skout support if it keeps happening.");
  });

  it("does not send someone to the plan or the connection when a record type simply is not supported", () => {
    const said = explainError(api(422, { code: "CRM_OBJECT_UNAVAILABLE", message: "Importing companies from HubSpot isn’t available yet." }), WHAT);
    expect(said).toContain("isn’t available yet");
    expect(said).toContain("Choose contacts instead.");
    expect(said).not.toMatch(/plan|Reconnect|Settings/);
  });

  /** WB2: the CRM messages used to say "Settings → CRM sync" and "Settings → Google Sheets". Neither is in the nav. */
  it("only names a settings page the person can actually find in the nav", async () => {
    const { readFileSync } = await import("node:fs");
    const { allNavGroups } = await import("@/components/workspace/nav-config");
    const findable = new Set(
      allNavGroups.flatMap((g) => [g.label.replace(/^Settings · /, ""), ...g.items.map((i) => i.label)]).map((l) => l.toLowerCase()),
    );
    const source = readFileSync("src/lib/workbooks-v2-errors.ts", "utf8");
    const pattern = /Settings → ([A-Z][A-Za-z ]*?)(?= and | then |[,.])/g;
    const named: string[] = [];
    for (let m = pattern.exec(source); m; m = pattern.exec(source)) named.push(m[1]!.trim().toLowerCase());
    expect(named.length).toBeGreaterThan(3);
    expect(named.filter((n, i) => named.indexOf(n) === i && !findable.has(n))).toEqual([]);
  });

});
