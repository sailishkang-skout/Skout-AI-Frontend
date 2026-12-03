"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { RefOption } from "@/lib/workbooks-v2-columns";
import { CONDITION_OPS, MAX_RULES, SENIORITY_LEVELS, isGroup, newGroup, newRule, type ConditionDraft, type ConditionOp, type GroupDraft, type Match, type RuleDraft } from "@/lib/workbooks-v2-settings";

/**
 * "Only run if" (WB2-075): comparisons chosen from lists, joined by "and" or "or", with one level of bracketed groups,
 * which is what the API's conditions can say.
 */
export function ConditionBuilder({ draft, options, onChange }: { draft: ConditionDraft; options: RefOption[]; onChange: (draft: ConditionDraft) => void }) {
  const setItem = (key: string, next: RuleDraft | GroupDraft | null) => onChange({ ...draft, items: draft.items.flatMap((item) => (item.key === key ? (next ? [next] : []) : [item])) });
  const full = draft.items.length >= MAX_RULES;
  return (
    <fieldset className="space-y-2">
      <legend className="font-medium">Only run if</legend>
      <p className="text-muted-foreground">Rows that don’t meet the condition are skipped and cost nothing. With no condition, every row runs.</p>
      {draft.items.length > 1 ? <MatchSelect label="Rows must meet" value={draft.match} onChange={(match) => onChange({ ...draft, match })} /> : null}
      {draft.items.map((item, i) =>
        isGroup(item) ? (
          <div key={item.key} role="group" aria-label={`Group ${i + 1}`} className="space-y-2 rounded-md border border-dashed p-2">
            <div className="flex items-end justify-between gap-2">
              <MatchSelect label="In this group" value={item.match} onChange={(match) => setItem(item.key, { ...item, match })} />
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove group ${i + 1}`} onClick={() => setItem(item.key, null)}>
                <X aria-hidden />
              </Button>
            </div>
            {item.rules.map((rule, j) => (
              <Rule
                key={rule.key}
                number={`${i + 1}.${j + 1}`}
                rule={rule}
                options={options}
                onChange={(next) => setItem(item.key, { ...item, rules: item.rules.flatMap((r) => (r.key === rule.key ? (next ? [next] : []) : [r])) })}
              />
            ))}
            {item.rules.length < MAX_RULES ? (
              <Button type="button" size="sm" variant="outline" onClick={() => setItem(item.key, { ...item, rules: [...item.rules, newRule()] })}>
                <Plus aria-hidden />
                Add to group {i + 1}
              </Button>
            ) : null}
          </div>
        ) : (
          <Rule key={item.key} number={String(i + 1)} rule={item} options={options} onChange={(next) => setItem(item.key, next)} />
        )
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={full || !options.length} onClick={() => onChange({ ...draft, items: [...draft.items, newRule()] })}>
          <Plus aria-hidden />
          Add condition
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={full || !options.length} onClick={() => onChange({ ...draft, items: [...draft.items, newGroup()] })}>
          <Plus aria-hidden />
          Add group
        </Button>
      </div>
    </fieldset>
  );
}

function MatchSelect({ label, value, onChange }: { label: string; value: Match; onChange: (match: Match) => void }) {
  return (
    <label className="block space-y-1">
      <span>{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value as Match)}>
        <option value="all">all of these (and)</option>
        <option value="any">any of these (or)</option>
      </Select>
    </label>
  );
}

function Rule({ number, rule, options, onChange }: { number: string; rule: RuleDraft; options: RefOption[]; onChange: (rule: RuleDraft | null) => void }) {
  const needs = CONDITION_OPS.find((o) => o.op === rule.op)!.needs;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-36 flex-1 space-y-1">
        <span className="sr-only">Condition {number} column</span>
        <Select value={rule.ref} onChange={(e) => onChange({ ...rule, ref: e.target.value })}>
          <option value="">Choose a column…</option>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="min-w-32 space-y-1">
        <span className="sr-only">Condition {number} comparison</span>
        <Select value={rule.op} onChange={(e) => onChange({ ...rule, op: e.target.value as ConditionOp })}>
          {CONDITION_OPS.map((o) => (
            <option key={o.op} value={o.op}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      {needs === "seniority" ? (
        <label className="min-w-32 flex-1 space-y-1">
          <span className="sr-only">Condition {number} value</span>
          <Select value={rule.value} onChange={(e) => onChange({ ...rule, value: e.target.value })}>
            <option value="">Choose a seniority…</option>
            {SENIORITY_LEVELS.map((l) => (
              <option key={l.level} value={l.level}>
                {l.label}
              </option>
            ))}
          </Select>
        </label>
      ) : needs === "nothing" ? null : (
        <label className="min-w-32 flex-1 space-y-1">
          <span className="sr-only">Condition {number} value</span>
          <Input value={rule.value} maxLength={1000} placeholder={needs === "list" ? "Values, separated by commas" : "Value"} onChange={(e) => onChange({ ...rule, value: e.target.value })} />
        </label>
      )}
      <Button type="button" size="sm" variant="ghost" aria-label={`Remove condition ${number}`} onClick={() => onChange(null)}>
        <X aria-hidden />
      </Button>
    </div>
  );
}
