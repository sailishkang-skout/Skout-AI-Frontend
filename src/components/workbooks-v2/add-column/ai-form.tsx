"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { authQueryOptions } from "@/lib/api-client";
import { promptForEditing, promptForSaving, useColumnToolsApi, type AiOutput, type AiTemplate } from "@/lib/workbooks-v2-columns";
import { refusalReasons } from "@/lib/workbooks-v2-import";
import { cellText } from "@/lib/workbooks-v2-grid";
import { useWorkbookPermissions } from "@/lib/workbook-permissions";
import { ColumnForm, useColumnForm, type Built } from "./column-form";
import { PromptEditor } from "./prompt-editor";
import { explainError } from "@/lib/workbooks-v2-errors";

const OUTPUTS = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "yes_no", label: "Yes or no" },
  { value: "category", label: "One of a list" },
  { value: "fields", label: "Several named values" },
] as const;
type OutputType = (typeof OUTPUTS)[number]["value"];
type Field = { name: string; type: "text" | "number" | "yes_no"; description?: string };

const FIELD_NAME = /^[a-zA-Z][a-zA-Z0-9_]{0,49}$/;

/** Where a test answer came from, so nobody takes it for a checked fact. */
function Source({ researched, sources }: { researched: boolean; sources: string[] }) {
  // Only web addresses become links.
  const links = sources.filter((s) => /^https?:\/\//i.test(s));
  return (
    <span className="block text-xs text-muted-foreground">
      {researched && links.length ? "AI answer, using: " : researched ? "AI answer after looking on the web; no source was given." : "AI answer from this row’s values only; not checked against any source."}
      {researched
        ? links.map((link) => (
            <a key={link} href={link} target="_blank" rel="noopener noreferrer" className="mr-2 break-all underline underline-offset-4">
              {link}
            </a>
          ))
        : null}
    </span>
  );
}

/**
 * An AI column: the prompt, what it answers with, and whether it may look on the web (WB2-060). The API renders the
 * prompt, asks the model and checks answers; nothing of that is done here.
 */
export function AiForm() {
  const { workbookId, options } = useColumnForm();
  const api = useColumnToolsApi();
  const { canRun } = useWorkbookPermissions();
  const templates = useQuery({ ...authQueryOptions, queryKey: ["workbooks-v2", workbookId, "ai-templates"], queryFn: () => api.aiTemplates(workbookId), staleTime: 0 });
  const [template, setTemplate] = useState<AiTemplate | null>(null);
  const [prompt, setPrompt] = useState("");
  const [type, setType] = useState<OutputType>("text");
  const [categories, setCategories] = useState("");
  const [fields, setFields] = useState<Field[]>([{ name: "", type: "text" }]);
  const [webResearch, setWebResearch] = useState(false);

  const use = (key: string) => {
    const chosen = templates.data?.find((t) => t.key === key) ?? null;
    setTemplate(chosen);
    if (!chosen) return;
    const output: AiOutput = chosen.config.output;
    setPrompt(promptForEditing(chosen.config.prompt, options));
    setType(output.type);
    if (output.type === "category") setCategories(output.options.join("\n"));
    if (output.type === "fields") setFields(output.fields);
    setWebResearch(chosen.config.webResearch);
  };

  const build = (): Built => {
    if (!prompt.trim()) return { problem: "Write a prompt." };
    const gap = template?.slots.find((s) => prompt.includes(`[${s.label}]`));
    if (gap) return { problem: `Replace “[${gap.label}]” in the prompt with a column.` };
    const saved = promptForSaving(prompt.trim(), options);
    if ("problem" in saved) return saved;
    let output: AiOutput;
    if (type === "category") {
      const list = categories.split("\n").map((c) => c.trim()).filter(Boolean);
      if (list.length < 2 || list.length > 50) return { problem: "List 2 to 50 choices, one on each line." };
      if (new Set(list.map((c) => c.toLowerCase())).size !== list.length) return { problem: "Each choice must be different." };
      output = { type, options: list };
    } else if (type === "fields") {
      const named = fields.map((f) => ({ name: f.name.trim(), type: f.type, ...(f.description ? { description: f.description } : {}) }));
      if (named.some((f) => !FIELD_NAME.test(f.name))) return { problem: "Give each value a name of letters, digits and underscores, starting with a letter." };
      if (new Set(named.map((f) => f.name.toLowerCase())).size !== named.length) return { problem: "Each value needs its own name." };
      output = { type, fields: named };
    } else output = { type };
    return { type: "ai", config: { prompt: saved.prompt, output, webResearch, ...(template ? { template: template.key } : {}) } };
  };

  const test = useMutation({
    mutationFn: () => {
      const built = build();
      if ("problem" in built) throw new Error(built.problem);
      return api.aiTest(workbookId, built.config);
    },
  });

  return (
    <ColumnForm suggestedName={template?.name ?? "AI column"} build={build}>
      <label className="block space-y-1">
        <span className="font-medium">Start from</span>
        <Select value={template?.key ?? ""} onChange={(e) => use(e.target.value)}>
          <option value="">A blank prompt</option>
          {templates.data?.map((t) => (
            <option key={t.key} value={t.key}>
              {t.name}
            </option>
          ))}
        </Select>
        {template ? <span className="block text-muted-foreground">{template.description}</span> : null}
      </label>
      {templates.isError ? <Alert variant="warning">{explainError(templates.error, "Templates could not be loaded. You can write your own prompt.")}</Alert> : null}
      <PromptEditor value={prompt} onChange={setPrompt} />
      <label className="block space-y-1">
        <span className="font-medium">Answers with</span>
        <Select value={type} onChange={(e) => setType(e.target.value as OutputType)}>
          {OUTPUTS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
      {type === "category" ? (
        <label className="block space-y-1">
          <span className="font-medium">Choices, one on each line</span>
          <textarea rows={4} className="w-full rounded-md border border-input bg-background px-3 py-2" value={categories} onChange={(e) => setCategories(e.target.value)} />
        </label>
      ) : null}
      {type === "fields" ? (
        <fieldset className="space-y-2">
          <legend className="font-medium">Values</legend>
          {fields.map((field, i) => (
            <div key={i} className="flex gap-2">
              <Input aria-label={`Value ${i + 1} name`} placeholder="Name" maxLength={50} value={field.name} onChange={(e) => setFields((l) => l.map((f, at) => (at === i ? { ...f, name: e.target.value } : f)))} />
              <Select aria-label={`Value ${i + 1} type`} value={field.type} onChange={(e) => setFields((l) => l.map((f, at) => (at === i ? { ...f, type: e.target.value as Field["type"] } : f)))}>
                <option value="text">Text</option>
                <option value="number">Number</option>
                <option value="yes_no">Yes or no</option>
              </Select>
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove value ${i + 1}`} disabled={fields.length === 1} onClick={() => setFields((l) => l.filter((_, at) => at !== i))}>
                <X aria-hidden />
              </Button>
            </div>
          ))}
          {fields.length < 20 ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setFields((l) => [...l, { name: "", type: "text" }])}>
              <Plus aria-hidden />
              Add a value
            </Button>
          ) : null}
        </fieldset>
      ) : null}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={webResearch} onChange={(e) => setWebResearch(e.target.checked)} />
        Let it look on the web
      </label>
      {canRun ? (
        <div className="space-y-2 rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">Testing asks the AI about 3 rows and uses your AI allowance. It saves nothing.</p>
            <Button type="button" size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>
              {test.isPending ? "Testing…" : "Test on 3 rows"}
            </Button>
          </div>
          {test.isError ? <Alert variant="error">{refusalReasons(test.error, "The test could not be run.").join(" ")}</Alert> : null}
          {test.data ? (
            test.data.rows.length ? (
              <ul className="divide-y" aria-label="Test answers">
                {test.data.rows.map((row, i) => (
                  <li key={row.rowId} className="py-1">
                    <span className="font-medium">Test row {i + 1}: </span>
                    {row.status === "ok" ? cellText(row.output as Parameters<typeof cellText>[0]) : <span className="text-destructive">{row.error}</span>}
                    {row.status === "ok" ? <Source researched={row.researched} sources={row.sources} /> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No row could be tested: rows need a value in every column the prompt reads.</p>
            )
          ) : null}
        </div>
      ) : (
        <p className="text-muted-foreground">Testing a prompt is for workspace owners and admins.</p>
      )}
    </ColumnForm>
  );
}
