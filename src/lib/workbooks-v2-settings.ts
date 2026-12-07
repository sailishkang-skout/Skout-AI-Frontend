import { useApiFetch } from "./api-client";
import type { RefOption, ColumnRef } from "./workbooks-v2-columns";
import { refKey, refOf } from "./workbooks-v2-columns";
import { SENIORITY_LEVELS } from "./workbook-formula";

/**
 * A column's settings as they are edited (WB2-075): the "Only run if" condition and the waterfall. The shapes are the
 * API's; it checks them and runs them. Nothing here judges a row or picks a source.
 */
export type ConditionOp = "is_empty" | "has_value" | "equals" | "not_equals" | "contains" | "not_contains" | "gt" | "gte" | "lt" | "lte" | "in" | "not_in" | "seniority_at_least";
export type Match = "all" | "any";
type Scalar = string | number | boolean;
export type Rule = ColumnRef & { op: ConditionOp; value?: Scalar | Scalar[] };
export interface Group {
  match: Match;
  rules: Rule[];
}
export interface Condition {
  match: Match;
  rules: Array<Rule | Group>;
}

export const CONDITION_OPS: Array<{ op: ConditionOp; label: string; needs: "nothing" | "value" | "text" | "comparable" | "list" | "seniority" }> = [
  { op: "is_empty", label: "is empty", needs: "nothing" },
  { op: "has_value", label: "has a value", needs: "nothing" },
  { op: "equals", label: "is", needs: "value" },
  { op: "not_equals", label: "is not", needs: "value" },
  { op: "contains", label: "contains", needs: "text" },
  { op: "not_contains", label: "does not contain", needs: "text" },
  { op: "gt", label: "is more than", needs: "comparable" },
  { op: "gte", label: "is at least", needs: "comparable" },
  { op: "lt", label: "is less than", needs: "comparable" },
  { op: "lte", label: "is at most", needs: "comparable" },
  { op: "in", label: "is any of", needs: "list" },
  { op: "not_in", label: "is none of", needs: "list" },
  // "Seniority is VP or above" (PRD D8). Values the list doesn't know never pass.
  { op: "seniority_at_least", label: "is a seniority of at least", needs: "seniority" },
];
export { SENIORITY_LEVELS };
/** The most rules, and groups, at one level. */
export const MAX_RULES = 10;

export interface RuleDraft {
  key: string;
  ref: string;
  op: ConditionOp;
  value: string;
}
export interface GroupDraft {
  key: string;
  match: Match;
  rules: RuleDraft[];
}
export interface ConditionDraft {
  match: Match;
  items: Array<RuleDraft | GroupDraft>;
}
export const isGroup = (item: RuleDraft | GroupDraft): item is GroupDraft => "rules" in item;

let made = 0;
export const newRule = (ref = ""): RuleDraft => ({ key: `r${++made}`, ref, op: "has_value", value: "" });
export const newGroup = (): GroupDraft => ({ key: `g${++made}`, match: "any", rules: [newRule()] });

export function conditionDraft(condition: Condition | undefined): ConditionDraft {
  const rule = (r: Rule): RuleDraft => ({ key: `r${++made}`, ref: refKey(r), op: r.op, value: Array.isArray(r.value) ? r.value.join(", ") : r.value === undefined ? "" : String(r.value) });
  return {
    match: condition?.match ?? "all",
    items: (condition?.rules ?? []).map((item) => ("rules" in item ? { key: `g${++made}`, match: item.match, rules: item.rules.map(rule) } : rule(item))),
  };
}

export type ValueKind = "text" | "number" | "date" | "checkbox" | "unknown";

const NUMBER = /^-?\d+(\.\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}([T ].*)?$/;

function readValue(text: string, kind: ValueKind): { value: Scalar } | { problem: string } {
  const clean = text.trim();
  if (kind === "number") return NUMBER.test(clean.replace(/,/g, "")) ? { value: Number(clean.replace(/,/g, "")) } : { problem: "Enter a number." };
  if (kind === "checkbox") return /^(true|yes|1|false|no|0)$/i.test(clean) ? { value: /^(true|yes|1)$/i.test(clean) } : { problem: "Enter yes or no." };
  if (kind === "date") return DATE.test(clean) ? { value: clean } : { problem: "Enter a date as YYYY-MM-DD." };
  return { value: clean };
}

function toRule(draft: RuleDraft, options: RefOption[], kindOf: (ref: ColumnRef) => ValueKind): { rule: Rule } | { problem: string } {
  const ref = refOf(options, draft.ref);
  if (!ref) return { problem: "Choose a column for every condition." };
  const name = options.find((o) => o.key === draft.ref)!.label;
  const op = CONDITION_OPS.find((o) => o.op === draft.op)!;
  if (op.needs === "nothing") return { rule: { ...ref, op: draft.op } };
  if (op.needs === "seniority") {
    const kind = kindOf(ref);
    if (kind !== "text" && kind !== "unknown") return { problem: `“${name}” isn’t a text column, so it can’t hold a seniority.` };
    return SENIORITY_LEVELS.some((l) => l.level === draft.value) ? { rule: { ...ref, op: draft.op, value: draft.value } } : { problem: `Choose a seniority for “${name}”.` };
  }
  if (!draft.value.trim()) return { problem: `Enter a value to compare “${name}” with.` };
  const kind = kindOf(ref);
  if (op.needs === "text") return { rule: { ...ref, op: draft.op, value: draft.value.trim() } };
  if (op.needs === "comparable") {
    const clean = draft.value.trim();
    if (kind !== "date" && NUMBER.test(clean.replace(/,/g, ""))) return { rule: { ...ref, op: draft.op, value: Number(clean.replace(/,/g, "")) } };
    return DATE.test(clean) ? { rule: { ...ref, op: draft.op, value: clean } } : { problem: `Compare “${name}” with a number or a date (YYYY-MM-DD).` };
  }
  if (op.needs === "value") {
    const read = readValue(draft.value, kind);
    return "problem" in read ? { problem: `“${name}”: ${read.problem}` } : { rule: { ...ref, op: draft.op, value: read.value } };
  }
  const parts = draft.value.split(",").map((p) => p.trim()).filter(Boolean);
  if (!parts.length || parts.length > 100) return { problem: `Enter 1 to 100 values for “${name}”, separated by commas.` };
  const values: Scalar[] = [];
  for (const part of parts) {
    const read = readValue(part, kind);
    if ("problem" in read) return { problem: `“${name}”: ${read.problem}` };
    values.push(read.value);
  }
  return { rule: { ...ref, op: draft.op, value: values } };
}

/** The condition a draft describes; undefined for none; or what is still incomplete. */
export function toCondition(draft: ConditionDraft, options: RefOption[], kindOf: (ref: ColumnRef) => ValueKind): { condition: Condition | undefined } | { problem: string } {
  const rules: Array<Rule | Group> = [];
  for (const item of draft.items) {
    if (!isGroup(item)) {
      const one = toRule(item, options, kindOf);
      if ("problem" in one) return one;
      rules.push(one.rule);
      continue;
    }
    if (!item.rules.length) return { problem: "Add a condition to every group, or remove the group." };
    const group: Rule[] = [];
    for (const inner of item.rules) {
      const one = toRule(inner, options, kindOf);
      if ("problem" in one) return one;
      group.push(one.rule);
    }
    rules.push({ match: item.match, rules: group });
  }
  return { condition: rules.length ? { match: draft.match, rules } : undefined };
}

/** A condition in words. */
export function describeCondition(condition: Condition | undefined, options: RefOption[]): string {
  if (!condition?.rules.length) return "Every row runs.";
  const rule = (r: Rule) => {
    const name = options.find((o) => o.key.toLowerCase() === refKey(r).toLowerCase())?.label ?? "a removed column";
    const op = CONDITION_OPS.find((o) => o.op === r.op)?.label ?? r.op;
    if (r.op === "seniority_at_least") return `${name} ${op} ${SENIORITY_LEVELS.find((l) => l.level === r.value)?.label ?? String(r.value)}`;
    const shown = (v: Scalar) => (typeof v === "boolean" ? (v ? "yes" : "no") : String(v));
    return [name, op, r.value === undefined ? null : Array.isArray(r.value) ? r.value.map(shown).join(", ") : shown(r.value)].filter(Boolean).join(" ");
  };
  const join = (match: Match) => (match === "all" ? " and " : " or ");
  const words = condition.rules.map((item) => ("rules" in item ? `(${item.rules.map(rule).join(join(item.match))})` : rule(item))).join(join(condition.match));
  return `Run only if ${words}.`;
}

export type Step = { source: "skout"; enabled: boolean } | { source: "own_key"; provider: string; enabled: boolean };
export const stepKey = (step: Step) => (step.source === "skout" ? "skout" : step.provider);

export interface OwnKeySource {
  provider: string;
  name: string;
}

/**
 * The editor's list: the column's saved order, then each connected provider it doesn't mention, switched off. There is
 * always exactly one Skout data block.
 */
export function waterfallRows(saved: Step[] | undefined, connected: OwnKeySource[]): Step[] {
  const rows: Step[] = saved?.length ? [...saved] : [{ source: "skout", enabled: true }];
  if (!rows.some((s) => s.source === "skout")) rows.unshift({ source: "skout", enabled: false });
  for (const source of connected) if (!rows.some((s) => stepKey(s) === source.provider)) rows.push({ source: "own_key", provider: source.provider, enabled: false });
  return rows;
}

/** What is saved: the order shown, without providers that were only offered and never switched on. */
export function waterfallSteps(rows: Step[], saved: Step[] | undefined): Step[] {
  return rows.filter((s) => s.source === "skout" || s.enabled || saved?.some((old) => stepKey(old) === stepKey(s)));
}

export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function useDataSourcesApi() {
  const fetchApi = useApiFetch();
  return {
    /** The workspace's own connected provider keys that can serve each operation. */
    ownKeys: () => fetchApi<{ data: Record<string, OwnKeySource[]> }>("/api/v1/workbooks-v2/data-sources").then((r) => r.data),
  };
}
