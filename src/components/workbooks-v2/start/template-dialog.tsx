"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { refusalReasons } from "@/lib/workbooks-v2-import";
import { MAX_WORKBOOK_NAME } from "@/lib/workbooks-v2";
import { TEMPLATES, useCreateFromTemplate, type WorkbookTemplate } from "@/lib/workbooks-v2-templates";

/** Starting a workbook with its columns already there (WB2-079). */
export function TemplateDialog({ onCreated, onClose }: { onCreated: (workbookId: string) => void; onClose: () => void }) {
  const create = useCreateFromTemplate();
  const [template, setTemplate] = useState<WorkbookTemplate | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!template || !name.trim() || busy) return;
    setBusy(true);
    setProblems([]);
    try {
      // A new key each time: a workbook from a failed attempt has been deleted and must not be handed back.
      onCreated((await create(template, name.trim(), crypto.randomUUID())).id);
    } catch (error) {
      setProblems(refusalReasons(error, "The workbook could not be made."));
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={busy ? () => {} : onClose} title="Start from a template" className="max-w-lg">
      <form className="space-y-4 text-sm" onSubmit={submit}>
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="sr-only">Templates</legend>
          {TEMPLATES.map((t) => (
            <label key={t.key} className="flex cursor-pointer items-start gap-3 rounded-md border p-3 focus-within:ring-2 focus-within:ring-ring">
              <input
                type="radio"
                name="template"
                className="mt-1"
                checked={template?.key === t.key}
                aria-label={t.name}
                onChange={() => {
                  setTemplate(t);
                  setName((current) => (!current || TEMPLATES.some((other) => other.name === current) ? t.name : current));
                }}
              />
              <span>
                <span className="block font-medium">{t.name}</span>
                <span className="text-muted-foreground">{t.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="block space-y-1">
          <span className="font-medium">Workbook name</span>
          <Input value={name} maxLength={MAX_WORKBOOK_NAME} disabled={busy} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="text-muted-foreground">You get the columns, with no rows. Everything can be edited, and nothing runs until you run it.</p>
        {problems.length ? (
          <Alert variant="error">
            {problems.map((problem) => (
              <p key={problem}>{problem}</p>
            ))}
            <p>No workbook was left behind.</p>
          </Alert>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={!template || !name.trim() || busy}>
            {busy ? "Creating…" : "Create workbook"}
          </Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
