"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { compilePattern } from "@/lib/workbook-formula";
import { FORMULAS, type ColumnRef, type FormulaFn } from "@/lib/workbooks-v2-columns";
import { ColumnForm, type Built } from "./column-form";
import { ColumnSelect } from "./column-picker";

const CONDITIONS = [
  { op: "has_value", label: "has a value", value: false },
  { op: "is_empty", label: "is empty", value: false },
  { op: "equals", label: "is", value: true },
  { op: "not_equals", label: "is not", value: true },
  { op: "contains", label: "contains", value: true },
  { op: "not_contains", label: "does not contain", value: true },
  { op: "gt", label: "is more than", value: true },
  { op: "lt", label: "is less than", value: true },
] as const;

type Operand = { kind: "text" | "column"; text: string; ref?: ColumnRef };
const noOperand: Operand = { kind: "text", text: "" };

/** A number where it reads as one, so it compares and formats as a number. */
const literal = (text: string): string | number => (/^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : text);

/** A formula column. The shared formula engine works it out, here for the rows on screen and on the server for all. */
export function FormulaForm({ fn }: { fn: FormulaFn }) {
  const label = FORMULAS.find((f) => f.fn === fn)!.label;
  const [source, setSource] = useState<ColumnRef | undefined>();
  const [choice, setChoice] = useState(fn === "split_name" ? "first" : fn === "change_case" ? "lower" : "year");
  const [parts, setParts] = useState<Array<{ ref?: ColumnRef; text?: string }>>([{}, {}]);
  const [separator, setSeparator] = useState(" ");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [flag, setFlag] = useState(false);
  const [rule, setRule] = useState<{ ref?: ColumnRef; op: string; value: string }>({ op: "has_value", value: "" });
  const [then, setThen] = useState<Operand>(noOperand);
  const [otherwise, setOtherwise] = useState<Operand>(noOperand);
  const [number, setNumber] = useState({ decimals: "2", prefix: "", suffix: "", thousands: true });
  const [pattern, setPattern] = useState("");
  const [group, setGroup] = useState("0");

  const operand = (o: Operand) => (o.kind === "column" ? o.ref : { value: o.text === "" ? null : literal(o.text) });

  const build = (): Built => {
    const done = (config: Record<string, unknown>): Built => ({ type: "formula", config: { fn, ...config } });
    if (fn === "join") {
      const filled = parts.flatMap<ColumnRef | { text: string }>((p) => (p.ref ? [p.ref] : p.text ? [{ text: p.text }] : []));
      return filled.some((p) => "columnId" in p) ? done({ parts: filled, separator }) : { problem: "Choose at least one column to join." };
    }
    if (fn === "first_non_empty") {
      const sources = parts.flatMap((p) => (p.ref ? [p.ref] : []));
      if (sources.length < 2) return { problem: "Choose at least two columns." };
      if (new Set(sources.map((s) => `${s.columnId}.${s.field ?? ""}`)).size !== sources.length) return { problem: "Choose each column once." };
      return done({ sources });
    }
    if (fn === "if_then_else") {
      if (!rule.ref) return { problem: "Choose the column to check." };
      const needs = CONDITIONS.find((c) => c.op === rule.op)!.value;
      if (needs && !rule.value.trim()) return { problem: "Enter what to compare with." };
      if ((then.kind === "column" && !then.ref) || (otherwise.kind === "column" && !otherwise.ref)) return { problem: "Choose a column for each result that uses one." };
      return done({ condition: { match: "all", rules: [{ ...rule.ref, op: rule.op, ...(needs ? { value: literal(rule.value) } : {}) }] }, then: operand(then), else: operand(otherwise) });
    }
    if (!source) return { problem: "Choose the column to read." };
    if (fn === "split_name") return done({ source, part: choice });
    if (fn === "change_case") return done({ source, case: choice });
    if (fn === "date_part") return done({ source, part: choice });
    if (fn === "find_replace") return find ? done({ source, find, replace, matchCase: flag }) : { problem: "Enter the text to find." };
    if (fn === "number_format") {
      const decimals = Number(number.decimals);
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 10) return { problem: "Decimal places go from 0 to 10." };
      return done({ source, decimals, thousandsSeparator: number.thousands, prefix: number.prefix, suffix: number.suffix });
    }
    if (fn === "regex_extract") {
      if (!pattern) return { problem: "Enter a pattern." };
      const compiled = compilePattern(pattern, flag);
      if (!compiled.ok) return { problem: "Formulas don’t support this pattern. Backreferences and lookarounds can’t be used." };
      const which = Number(group);
      if (!Number.isInteger(which) || which < 0 || which > compiled.pattern.groups) return { problem: `The pattern has ${compiled.pattern.groups} capture groups.` };
      return done({ source, pattern, ignoreCase: flag, group: which });
    }
    return done({ source });
  };

  const select = (title: string, value: string, set: (v: string) => void, options: Array<[string, string]>) => (
    <label className="block space-y-1">
      <span className="font-medium">{title}</span>
      <Select value={value} onChange={(e) => set(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>
    </label>
  );
  const text = (title: string, value: string, set: (v: string) => void, max: number) => (
    <label className="block space-y-1">
      <span className="font-medium">{title}</span>
      <Input value={value} maxLength={max} onChange={(e) => set(e.target.value)} />
    </label>
  );
  const check = (title: string, value: boolean, set: (v: boolean) => void) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} />
      {title}
    </label>
  );
  const result = (title: string, value: Operand, set: (v: Operand) => void) => (
    <fieldset className="space-y-1">
      <legend className="font-medium">{title}</legend>
      <Select aria-label={`${title}: kind`} value={value.kind} onChange={(e) => set({ ...value, kind: e.target.value as Operand["kind"] })}>
        <option value="text">Fixed text or number</option>
        <option value="column">A column’s value</option>
      </Select>
      {value.kind === "column" ? (
        <ColumnSelect label={`${title}: column`} value={value.ref} onChange={(ref) => set({ ...value, ref })} />
      ) : (
        <Input aria-label={`${title}: value`} maxLength={1000} placeholder="Leave empty for an empty cell" value={value.text} onChange={(e) => set({ ...value, text: e.target.value })} />
      )}
    </fieldset>
  );

  const many = fn === "join" || fn === "first_non_empty";
  return (
    <ColumnForm suggestedName={label} build={build}>
      {many ? (
        <div className="space-y-2">
          {parts.map((part, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                {part.text !== undefined ? (
                  text(`Part ${i + 1}: fixed text`, part.text, (v) => setParts((l) => l.map((p, at) => (at === i ? { text: v } : p))), 200)
                ) : (
                  <ColumnSelect label={`${fn === "join" ? "Part" : "Column"} ${i + 1}`} value={part.ref} onChange={(ref) => setParts((l) => l.map((p, at) => (at === i ? { ref } : p)))} />
                )}
              </div>
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove part ${i + 1}`} disabled={parts.length <= 1} onClick={() => setParts((l) => l.filter((_, at) => at !== i))}>
                <X aria-hidden />
              </Button>
            </div>
          ))}
          {parts.length < 20 ? (
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setParts((l) => [...l, {}])}>
                <Plus aria-hidden />
                Add a column
              </Button>
              {fn === "join" ? (
                <Button type="button" size="sm" variant="outline" onClick={() => setParts((l) => [...l, { text: "" }])}>
                  Add fixed text
                </Button>
              ) : null}
            </div>
          ) : null}
          {fn === "join" ? text("Between parts", separator, setSeparator, 20) : null}
        </div>
      ) : fn === "if_then_else" ? (
        <>
          <ColumnSelect label="If column" value={rule.ref} onChange={(ref) => setRule({ ...rule, ref })} />
          {select("Condition", rule.op, (op) => setRule({ ...rule, op }), CONDITIONS.map((c) => [c.op, c.label]))}
          {CONDITIONS.find((c) => c.op === rule.op)!.value ? text("Compared with", rule.value, (value) => setRule({ ...rule, value }), 1000) : null}
          {result("Then", then, setThen)}
          {result("Otherwise", otherwise, setOtherwise)}
        </>
      ) : (
        <ColumnSelect label="Read from" value={source} onChange={setSource} />
      )}
      {fn === "split_name" ? select("Part", choice, setChoice, [["first", "First name"], ["last", "Last name"]]) : null}
      {fn === "change_case" ? select("Case", choice, setChoice, [["lower", "lower case"], ["upper", "UPPER CASE"], ["title", "Title Case"], ["sentence", "Sentence case"]]) : null}
      {fn === "date_part" ? select("Part", choice, setChoice, [["year", "Year"], ["quarter", "Quarter"], ["month", "Month"], ["day", "Day"], ["weekday", "Weekday"]]) : null}
      {fn === "find_replace" ? (
        <>
          {text("Find", find, setFind, 500)}
          {text("Replace with", replace, setReplace, 500)}
          {check("Match upper and lower case", flag, setFlag)}
        </>
      ) : null}
      {fn === "number_format" ? (
        <>
          {text("Decimal places", number.decimals, (decimals) => setNumber({ ...number, decimals }), 2)}
          {text("Before the number", number.prefix, (prefix) => setNumber({ ...number, prefix }), 10)}
          {text("After the number", number.suffix, (suffix) => setNumber({ ...number, suffix }), 10)}
          {check("Separate thousands", number.thousands, (thousands) => setNumber({ ...number, thousands }))}
        </>
      ) : null}
      {fn === "regex_extract" ? (
        <>
          {text("Pattern", pattern, setPattern, 200)}
          {text("Capture group (0 for the whole match)", group, setGroup, 2)}
          {check("Ignore upper and lower case", flag, setFlag)}
        </>
      ) : null}
    </ColumnForm>
  );
}
